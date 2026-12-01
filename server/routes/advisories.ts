// UC28 Publish Cyber Security Advisories: save draft / publish (upsert) and acknowledgments.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import { ADVISORY_MESSAGES, type AcknowledgeAdvisoryArgs, type SaveAdvisoryArgs } from '../../src/api/contracts/advisories'
import { advisoryErrors, audienceRoles, firstError, SEVERITIES } from '../../src/lib/contentRules'
import { lengthBetween } from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import type { Advisory } from '../../src/store/types'
import { requireRole, requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, notFound } from '../lib/errors'
import { nextId, notify, writeAudit } from '../lib/effects'
import { body } from '../lib/http'
import { insertItem, loadItems, updateItem } from '../tables/define'
import { advisoriesTable } from '../tables'

export function advisoriesRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/save', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<SaveAdvisoryArgs>(c)
    if (a.status !== 'Draft' && a.status !== 'Published') throw badRequest('Unknown advisory status.', 'status')
    if (!SEVERITIES.includes(a.severity)) throw badRequest('Select a severity.', 'severity')
    const actions = (a.actions ?? []).map((x) => x.trim()).filter(Boolean)
    const references = (a.references ?? []).map((x) => x.trim()).filter(Boolean)
    const audience = a.audience ?? []
    // Drafts only need a valid title (same as the page); publishing checks every field.
    const err =
      a.status === 'Draft'
        ? firstError({ title: lengthBetween('Title', a.title ?? '', 5, 120) })
        : firstError(advisoryErrors({ title: a.title ?? '', audience, summary: a.summary ?? '', details: a.details ?? '', actions, references, effective: a.effectiveDate ?? '' }))
    if (err) throw badRequest(err.message, err.field)

    const id = tx(db, () => {
      const existing = a.id ? loadItems(db, advisoriesTable, 'id = ?', a.id)[0] : undefined
      if (a.id && !existing) throw notFound(ADVISORY_MESSAGES.unavailable)
      const id = existing?.id ?? nextId(db, 'advisories', 'id', 'ADV', 2)
      const data: Omit<Advisory, 'id' | 'acks'> = {
        title: a.title.trim(),
        severity: a.severity,
        audience,
        summary: (a.summary ?? '').trim(),
        details: a.details ?? '',
        actions,
        references,
        effectiveDate: a.effectiveDate,
        status: a.status,
        requireAck: !!a.requireAck,
        publishedAt: a.status === 'Published' ? (existing?.publishedAt ?? nowIso()) : null,
        author: existing?.author ?? me.username,
      }
      // Update in place keeps the list position (the mock replaces by index); acks are kept.
      if (existing) updateItem(db, advisoriesTable, 'id', id, data)
      else insertItem(db, advisoriesTable, { id, acks: [], ...data })
      if (a.status === 'Published') {
        if (a.notify !== false) {
          const roles = audienceRoles(audience)
          const users = (db.prepare("SELECT username, role FROM users WHERE status = 'Active' ORDER BY rowid").all() as { username: string; role: string }[])
            .filter((u) => (roles as string[]).includes(u.role))
            .map((u) => u.username)
          notify(db, users, `New ${a.severity.toLowerCase()} severity advisory: ${data.title}`, `/advisories/${id}`)
        }
        writeAudit(db, me, 'Advisory Published', id, { newValue: data.title })
      }
      return id
    })
    return c.json<Created>({ id })
  })

  // "I have read this advisory": idempotent thanks to the advisory_acks primary key.
  r.post('/acknowledge', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<AcknowledgeAdvisoryArgs>(c)
    tx(db, () => {
      const adv = loadItems(db, advisoriesTable, 'id = ?', a.id)[0]
      if (!adv || adv.status !== 'Published') throw notFound(ADVISORY_MESSAGES.unavailable)
      if (!adv.requireAck) throw badRequest('This advisory does not require acknowledgment.')
      db.prepare('INSERT OR IGNORE INTO advisory_acks (advisory_id, username) VALUES (?, ?)').run(a.id, me.username)
    })
    return c.json({ ok: true })
  })

  return r
}
