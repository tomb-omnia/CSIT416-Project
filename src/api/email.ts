// UC15 Report Suspicious Email, UC19 Classify Reported Emails, UC20 Manage Domain Blocklist.
// Reference area: other units follow this pattern (see docs/backend-conventions.md).

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
import { EMAIL_MESSAGES, type BlockDomainArgs, type ClassifyEmailArgs, type OpenForClassifyArgs, type SubmitEmailReportArgs, type UnblockDomainArgs } from './contracts/email'
import { emailReportDupKey } from '../lib/dedupe'
import { mailboxEntryForReport } from '../lib/purge'
import { reportId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import * as V from '../lib/validators'
import { emailReportScan } from '../store/mockRules'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { EmailReport } from '../store/types'

export const email = {
  submitReport: defineAction<SubmitEmailReportArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const key = emailReportDupKey(me.username, a.sender, a.subject)
      if (s.reports.some((r) => r.kind === 'email' && emailReportDupKey(r.reporter, r.sender, r.subject) === key)) throw new ApiError('DUPLICATE', EMAIL_MESSAGES.duplicate)
      const id = reportId(s.reports.map((r) => r.id))
      const report: EmailReport = {
        kind: 'email', id, reporter: me.username, sender: a.sender.trim(), subject: a.subject, content: a.content, submittedAt: nowIso(), status: 'Pending Review',
        scan: emailReportScan(a.sender, a.content, s.blocklist),
      }
      const officers = s.users.filter((u) => u.role === 'officer').map((u) => u.username)
      ctx.mutate((d) => {
        d.reports.push(report)
        const mail = mailboxEntryForReport(d.mailbox, report, me.email)
        if (mail) d.mailbox.push(mail)
        if (a.notify !== false) pushNotification(d, officers, `New reported email ${id} is pending review.`, '/security/reports')
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/email/reports', a),
  }),

  /** UC19 3A1: throws CONFLICT if another officer classified this report after the queue loaded. */
  openForClassify: defineAction<OpenForClassifyArgs>({
    mock: (ctx, a) => {
      const r = ctx.getState().reports.find((x) => x.id === a.id)
      if (r?.kind !== 'email' || !r.conflict) return
      const at = nowIso()
      ctx.mutate((d) => {
        const x = d.reports.find((y) => y.id === a.id)
        if (x && x.kind === 'email') Object.assign(x, { status: 'Classified - Phishing', classifiedBy: 'sbello', classifiedAt: at, conflict: false })
      })
      throw new ApiError('CONFLICT', EMAIL_MESSAGES.alreadyClassified)
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/email/reports/open', a)
    },
  }),

  classify: defineAction<ClassifyEmailArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const r = ctx.getState().reports.find((x) => x.id === a.id)
      if (!r || r.kind !== 'email') throw new ApiError('NOT_FOUND', 'Unable to load report details. Please try again later.')
      if (r.status !== 'Pending Review' || r.conflict) throw new ApiError('CONFLICT', EMAIL_MESSAGES.alreadyClassified)
      const status = `Classified - ${a.classification}` as const
      const at = nowIso()
      ctx.mutate((d) => {
        const x = d.reports.find((y) => y.id === a.id)
        if (x && x.kind === 'email') Object.assign(x, { status, classifiedBy: me.username, classifiedAt: at, notes: a.notes })
        pushAudit(d, me, 'Report Classified', a.id, { oldValue: 'Pending Review', newValue: status })
        if (a.notify !== false) pushNotification(d, r.reporter, `Your report (${a.id}) has been reviewed and classified as ${a.classification}. Thank you for using Phishguard.`, '/my-reports')
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/email/reports/classify', a)
    },
  }),

  blockDomain: defineAction<BlockDomainArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const domain = a.domain.trim().toLowerCase()
      const err = V.blockDomain(a.domain, ctx.getState().blocklist.map((b) => b.domain))
      if (err) throw new ApiError('VALIDATION', err, 'domain')
      const reason = a.reason.trim()
      const at = nowIso()
      ctx.mutate((d) => {
        d.blocklist.unshift({ domain, reason, blockedAt: at, blockedBy: me.username })
        pushAudit(d, me, 'Domain Blocked', domain, { newValue: reason })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/email/blocklist', a)
    },
  }),

  unblockDomain: defineAction<UnblockDomainArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      ctx.mutate((d) => {
        d.blocklist = d.blocklist.filter((b) => b.domain !== a.domain)
        pushAudit(d, me, 'Domain Unblocked', a.domain, { oldValue: 'Blocked', newValue: 'Removed' })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/email/blocklist/remove', a)
    },
  }),
}
