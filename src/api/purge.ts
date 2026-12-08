// UC18 Purge Malicious Emails. Rules shared with the server live in src/lib/purge.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { PurgeEmailsArgs, PurgeResult } from './contracts/purge'
import { PURGE_MESSAGES, PURGE_NOTICE, PURGED_STATUS, planPurge, purgeAuditValue } from '../lib/purge'
import * as V from '../lib/validators'
import { pushAudit, pushNotification } from '../store/draftHelpers'

export const purge = {
  purgeEmails: defineAction<PurgeEmailsArgs, PurgeResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!a.ids.length) throw new ApiError('VALIDATION', PURGE_MESSAGES.selectOne, 'ids')
      const rErr = V.purgeReason(a.reason)
      if (rErr) throw new ApiError('VALIDATION', rErr, 'reason')
      const failed = a.failedIds ?? []
      const s = ctx.getState()
      const plan = planPurge(s.mailbox, s.reports, a.ids.filter((id) => !failed.includes(id)))
      if (!plan.purged.length && !failed.length) throw new ApiError('CONFLICT', PURGE_MESSAGES.alreadyPurged)
      const purgedIds = plan.purged.map((m) => m.id)
      const purgedKeys = new Set(plan.purged.map((m) => `${m.sender}|${m.subject}`.toLowerCase()))
      ctx.mutate((d) => {
        for (const m of d.mailbox) if (purgedIds.includes(m.id)) m.purged = true
        for (const msg of d.inbox) {
          if (
            (msg.mailboxId && purgedIds.includes(msg.mailboxId)) ||
            purgedKeys.has(`${msg.sender}|${msg.subject}`.toLowerCase())
          ) {
            msg.purged = true
          }
        }
        for (const r of d.reports) if (plan.resolvedReportIds.includes(r.id)) r.status = PURGED_STATUS
        pushAudit(d, me, 'Email Purged', a.criteria, { newValue: purgeAuditValue(plan.purged.length, plan.inboxes, a.reason), result: failed.length ? 'Failure' : 'Success' })
        if (a.notify !== false && plan.reporters.length) pushNotification(d, plan.reporters, PURGE_NOTICE, '/my-reports')
      })
      return { emails: plan.purged.length, inboxes: plan.inboxes, resolvedReportIds: plan.resolvedReportIds }
    },
    backend: (a) => apiFetch<PurgeResult>('POST', '/api/purge', a),
  }),
}
