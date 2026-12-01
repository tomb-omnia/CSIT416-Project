// UC25 Publish Phishing/Scam Bulletin Notice. Mirrors server/routes/bulletins.ts.

import { defineAction, requireMe, type ActionCtx } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
import { BULLETIN_MESSAGES, type BulletinInput, type PublishBulletinArgs, type RetireBulletinArgs, type SaveBulletinDraftArgs } from './contracts/bulletins'
import { bulletinContentErrors, bulletinExpiresError, firstError } from '../lib/contentRules'
import { lengthBetween } from '../lib/validators'
import { nextSeqId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { Bulletin, User } from '../store/types'

/** Id of the draft being saved again / published, or a new id. */
function bulletinId(ctx: ActionCtx, id?: string) {
  const list = ctx.getState().bulletins
  if (id) {
    if (!list.some((b) => b.id === id && b.draft)) throw new ApiError('NOT_FOUND', BULLETIN_MESSAGES.draftUnavailable)
    return id
  }
  return nextSeqId('BUL', list.map((b) => b.id), 2)
}

function toBulletin(id: string, a: BulletinInput, me: User, draft: boolean): Bulletin {
  const { headline, threatType, lookFor, whatToDo, sampleSender, sampleSubject, sampleLink, expiresAt, banner } = a
  const b: Bulletin = { id, headline, threatType, lookFor, whatToDo, sampleSender, sampleSubject, sampleLink, expiresAt, banner, publishedAt: nowIso(), publishedBy: me.username, retired: false }
  if (draft) b.draft = true
  return b
}

export const bulletins = {
  /** UC25 8A1: save without publishing. */
  saveDraft: defineAction<SaveBulletinDraftArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = lengthBetween('Headline', a.headline, 5, 100)
      if (err) throw new ApiError('VALIDATION', err, 'headline')
      const id = bulletinId(ctx, a.id)
      const b = toBulletin(id, a, me, true)
      ctx.mutate((d) => {
        d.bulletins = d.bulletins.filter((x) => x.id !== id)
        d.bulletins.unshift(b)
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/bulletins/draft', a),
  }),

  publish: defineAction<PublishBulletinArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = firstError({ ...bulletinContentErrors(a), expires: bulletinExpiresError(a.expiresAt) })
      if (err) throw new ApiError('VALIDATION', err.message, err.field)
      const id = bulletinId(ctx, a.id)
      const b = toBulletin(id, a, me, false)
      const s = ctx.getState()
      const active = s.users.filter((u) => u.status === 'Active').map((u) => u.username)
      const at = nowIso()
      ctx.mutate((d) => {
        d.bulletins = d.bulletins.filter((x) => x.id !== id)
        d.bulletins.unshift(b)
        if (a.notify !== false) pushNotification(d, active, `New scam bulletin: ${a.headline}`, `/bulletins#${id}`)
        pushAudit(d, me, 'Bulletin Published', id, { newValue: a.headline })
        if (a.caseId) d.investigations.find((c) => c.id === a.caseId)?.timeline.push({ id: `t-${id}`, at, by: me.username, text: `Bulletin ${id} published.`, auto: true })
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/bulletins/publish', a),
  }),

  retire: defineAction<RetireBulletinArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!ctx.getState().bulletins.some((b) => b.id === a.id && !b.draft)) throw new ApiError('NOT_FOUND', 'This bulletin is no longer available.')
      ctx.mutate((d) => {
        const b = d.bulletins.find((x) => x.id === a.id)
        if (b) b.retired = true
        pushAudit(d, me, 'Bulletin Retired', a.id)
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/bulletins/retire', a)
    },
  }),
}
