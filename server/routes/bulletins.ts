// UC25 Publish Phishing/Scam Bulletin Notice: save draft (8A1), publish, retire.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import { BULLETIN_MESSAGES, type BulletinInput, type PublishBulletinArgs, type RetireBulletinArgs, type SaveBulletinDraftArgs } from '../../src/api/contracts/bulletins'
import { bulletinContentErrors, bulletinExpiresError, firstError, THREAT_TYPES } from '../../src/lib/contentRules'
import { lengthBetween } from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import type { Bulletin, Investigation, User } from '../../src/store/types'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, notFound } from '../lib/errors'
import { nextId, notify, writeAudit } from '../lib/effects'
import { body } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { bulletinsTable, investigationsTable } from '../tables'

function toBulletin(id: string, a: BulletinInput, me: User, draft: boolean): Bulletin {
  const b: Bulletin = {
    id,
    headline: a.headline ?? '',
    threatType: a.threatType,
    lookFor: a.lookFor ?? '',
    whatToDo: a.whatToDo ?? '',
    sampleSender: a.sampleSender ?? '',
    sampleSubject: a.sampleSubject ?? '',
    sampleLink: a.sampleLink ?? '',
    expiresAt: a.expiresAt,
    banner: !!a.banner,
    publishedAt: nowIso(),
    publishedBy: me.username,
    retired: false,
  }
  if (draft) b.draft = true
  return b
}

export function bulletinsRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  /** Existing draft being saved again or published; undefined when creating. */
  const existingDraft = (id?: string) => {
    if (!id) return undefined
    const b = loadItems(db, bulletinsTable, 'id = ?', id)[0]
    if (!b || !b.draft) throw notFound(BULLETIN_MESSAGES.draftUnavailable)
    return b
  }

  /** Replace by id: delete then insert, so the saved bulletin moves to the front like the mock. */
  const replace = (b: Bulletin) => {
    db.prepare('DELETE FROM bulletins WHERE id = ?').run(b.id)
    insertItem(db, bulletinsTable, b)
  }

  r.post('/draft', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<SaveBulletinDraftArgs>(c)
    // ASSUMPTION: like advisory and article drafts, a bulletin draft only needs a valid headline.
    const err = lengthBetween('Headline', a.headline ?? '', 5, 100)
    if (err) throw badRequest(err, 'headline')
    const id = tx(db, () => {
      const id = existingDraft(a.id)?.id ?? nextId(db, 'bulletins', 'id', 'BUL', 2)
      replace(toBulletin(id, { ...a, threatType: THREAT_TYPES.includes(a.threatType) ? a.threatType : 'Other' }, me, true))
      return id
    })
    return c.json<Created>({ id })
  })

  r.post('/publish', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<PublishBulletinArgs>(c)
    const err = firstError({ ...bulletinContentErrors({ headline: a.headline ?? '', lookFor: a.lookFor ?? '', whatToDo: a.whatToDo ?? '', sampleLink: a.sampleLink ?? '' }), expires: bulletinExpiresError(a.expiresAt ?? null) })
    if (err) throw badRequest(err.message, err.field)
    if (!THREAT_TYPES.includes(a.threatType)) throw badRequest('Select a threat type.', 'threatType')
    const id = tx(db, () => {
      const id = existingDraft(a.id)?.id ?? nextId(db, 'bulletins', 'id', 'BUL', 2)
      replace(toBulletin(id, a, me, false))
      if (a.notify !== false) {
        const active = (db.prepare("SELECT username FROM users WHERE status = 'Active' ORDER BY rowid").all() as { username: string }[]).map((u) => u.username)
        notify(db, active, `New scam bulletin: ${a.headline}`, `/bulletins#${id}`)
      }
      writeAudit(db, me, 'Bulletin Published', id, { newValue: a.headline })
      // Opened from a UC27 investigation: record it on the case timeline.
      const kase: Investigation | undefined = a.caseId ? loadItems(db, investigationsTable, 'id = ?', a.caseId)[0] : undefined
      if (kase) {
        const timeline = [...kase.timeline, { id: `t-${id}`, at: nowIso(), by: me.username, text: `Bulletin ${id} published.`, auto: true }]
        db.prepare('UPDATE investigations SET timeline = ? WHERE id = ?').run(JSON.stringify(timeline), kase.id)
      }
      return id
    })
    return c.json<Created>({ id })
  })

  r.post('/retire', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<RetireBulletinArgs>(c)
    tx(db, () => {
      const changed = db.prepare('UPDATE bulletins SET retired = 1 WHERE id = ? AND draft IS NOT 1').run(a.id).changes
      if (!changed) throw notFound('This bulletin is no longer available.')
      writeAudit(db, me, 'Bulletin Retired', a.id)
    })
    return c.json({ ok: true })
  })

  return r
}
