// UC28 Publish Cyber Security Advisories. Mirrors server/routes/advisories.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
import { ADVISORY_MESSAGES, type AcknowledgeAdvisoryArgs, type SaveAdvisoryArgs } from './contracts/advisories'
import { advisoryErrors, audienceRoles, firstError } from '../lib/contentRules'
import { lengthBetween } from '../lib/validators'
import { nextSeqId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { Advisory } from '../store/types'

export const advisories = {
  /** Create or update an advisory as a Draft or Published. Returns its id. */
  save: defineAction<SaveAdvisoryArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const actions = a.actions.map((x) => x.trim()).filter(Boolean)
      const references = a.references.map((x) => x.trim()).filter(Boolean)
      const err =
        a.status === 'Draft'
          ? firstError({ title: lengthBetween('Title', a.title, 5, 120) })
          : firstError(advisoryErrors({ title: a.title, audience: a.audience, summary: a.summary, details: a.details, actions, references, effective: a.effectiveDate }))
      if (err) throw new ApiError('VALIDATION', err.message, err.field)
      const s = ctx.getState()
      const existing = a.id ? s.advisories.find((x) => x.id === a.id) : undefined
      if (a.id && !existing) throw new ApiError('NOT_FOUND', ADVISORY_MESSAGES.unavailable)
      const adv: Advisory = {
        id: existing?.id ?? nextSeqId('ADV', s.advisories.map((x) => x.id), 2),
        title: a.title.trim(), severity: a.severity, audience: a.audience, summary: a.summary.trim(), details: a.details,
        actions, references, effectiveDate: a.effectiveDate, status: a.status, requireAck: a.requireAck, acks: existing?.acks ?? [],
        publishedAt: a.status === 'Published' ? (existing?.publishedAt ?? nowIso()) : null, author: existing?.author ?? me.username,
      }
      const roles = audienceRoles(a.audience)
      const recipients = s.users.filter((u) => roles.includes(u.role) && u.status === 'Active').map((u) => u.username)
      ctx.mutate((d) => {
        const i = d.advisories.findIndex((x) => x.id === adv.id)
        if (i >= 0) d.advisories[i] = adv
        else d.advisories.unshift(adv)
        if (a.status === 'Published') {
          if (a.notify !== false) pushNotification(d, recipients, `New ${adv.severity.toLowerCase()} severity advisory: ${adv.title}`, `/advisories/${adv.id}`)
          pushAudit(d, me, 'Advisory Published', adv.id, { newValue: adv.title })
        }
      })
      return { id: adv.id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/advisories/save', a),
  }),

  /** "I have read this advisory". Idempotent. */
  acknowledge: defineAction<AcknowledgeAdvisoryArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const adv = ctx.getState().advisories.find((x) => x.id === a.id)
      if (!adv || adv.status !== 'Published') throw new ApiError('NOT_FOUND', ADVISORY_MESSAGES.unavailable)
      if (adv.acks.includes(me.username)) return
      ctx.mutate((d) => {
        d.advisories.find((x) => x.id === a.id)?.acks.push(me.username)
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/advisories/acknowledge', a)
    },
  }),
}
