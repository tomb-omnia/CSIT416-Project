// DB-backed User Inbox actions (mock + backend parity). Server: server/routes/inbox.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import { EMAIL_MESSAGES } from './contracts/email'
import type {
  ClickInboxLinkArgs,
  ClickInboxLinkResult,
  MarkInboxReadArgs,
  ReportInboxEmailArgs,
  ReportInboxEmailResult,
} from './contracts/inbox'
import { nowIso } from '../lib/dates'
import { emailReportDupKey } from '../lib/dedupe'
import { reportId } from '../lib/ids'
import { mailboxEntryForReport } from '../lib/purge'
import { pushActivity, pushNotification } from '../store/draftHelpers'
import { emailReportScan } from '../store/mockRules'
import type { EmailReport, PhishingTest, TestResult } from '../store/types'

function markTestResult(test: PhishingTest | undefined, username: string, patch: Partial<Pick<TestResult, 'opened' | 'clicked' | 'reported'>>) {
  if (!test || test.status !== 'Sent') return
  const existing = test.results.find((r) => r.username === username)
  if (existing) {
    if (patch.opened) existing.opened = true
    if (patch.clicked) existing.clicked = true
    if (patch.reported) existing.reported = true
  } else {
    test.results.push({
      username,
      received: true,
      opened: !!patch.opened,
      clicked: !!patch.clicked,
      reported: !!patch.reported,
    })
  }
}

export const inbox = {
  markRead: defineAction<MarkInboxReadArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const msg = ctx.getState().inbox.find((m) => m.id === a.id && m.recipient === me.username && !m.purged)
      if (!msg) throw new ApiError('NOT_FOUND', 'Message not found.')
      ctx.mutate((d) => {
        const m = d.inbox.find((x) => x.id === a.id)
        if (m) m.read = true
        if (msg.kind === 'phishing_test' && msg.phishingTestId) {
          markTestResult(d.tests.find((t) => t.id === msg.phishingTestId), me.username, { opened: true })
        }
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/inbox/read', a)
    },
  }),

  clickLink: defineAction<ClickInboxLinkArgs, ClickInboxLinkResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const msg = ctx.getState().inbox.find((m) => m.id === a.id && m.recipient === me.username && !m.purged)
      if (!msg) throw new ApiError('NOT_FOUND', 'Message not found.')
      ctx.mutate((d) => {
        const m = d.inbox.find((x) => x.id === a.id)
        if (m) m.read = true
        if (msg.kind === 'phishing_test' && msg.phishingTestId) {
          markTestResult(d.tests.find((t) => t.id === msg.phishingTestId), me.username, { opened: true, clicked: true })
          pushActivity(d, me.username, 'Phishing Test Clicked')
        }
      })
      if (msg.kind === 'phishing_test' && msg.phishingTestId) return { testId: msg.phishingTestId }
      if (msg.resetToken) return { resetToken: msg.resetToken, email: me.email }
      return {}
    },
    backend: (a) => apiFetch<ClickInboxLinkResult>('POST', '/api/inbox/click', a),
  }),

  reportEmail: defineAction<ReportInboxEmailArgs, ReportInboxEmailResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const msg = s.inbox.find((m) => m.id === a.id && m.recipient === me.username && !m.purged)
      if (!msg) throw new ApiError('NOT_FOUND', 'Message not found.')
      if (msg.reportedId) throw new ApiError('DUPLICATE', EMAIL_MESSAGES.duplicate)

      if (msg.kind === 'phishing_test' && msg.phishingTestId) {
        ctx.mutate((d) => {
          const m = d.inbox.find((x) => x.id === a.id)
          if (m) {
            m.read = true
            m.reportedId = 'SIMULATED'
          }
          markTestResult(d.tests.find((t) => t.id === msg.phishingTestId), me.username, { opened: true, reported: true })
          pushActivity(d, me.username, 'Phishing Test Reported')
        })
        return { simulated: true }
      }

      const key = emailReportDupKey(me.username, msg.sender, msg.subject)
      if (s.reports.some((r) => r.kind === 'email' && emailReportDupKey(r.reporter, r.sender, r.subject) === key)) {
        throw new ApiError('DUPLICATE', EMAIL_MESSAGES.duplicate)
      }
      const id = reportId(s.reports.map((r) => r.id))
      const content = `From: ${msg.fromName} <${msg.sender}>\nSubject: ${msg.subject}\n\n${msg.body}`
      const report: EmailReport = {
        kind: 'email',
        id,
        reporter: me.username,
        sender: msg.sender,
        subject: msg.subject,
        content,
        submittedAt: nowIso(),
        status: 'Pending Review',
        scan: emailReportScan(msg.sender, content, s.blocklist),
      }
      const officers = s.users.filter((u) => u.role === 'officer').map((u) => u.username)
      ctx.mutate((d) => {
        const m = d.inbox.find((x) => x.id === a.id)
        if (m) {
          m.read = true
          m.reportedId = id
        }
        d.reports.push(report)
        const mail = mailboxEntryForReport(d.mailbox, report, me.email)
        if (mail) d.mailbox.push(mail)
        if (a.notify !== false) pushNotification(d, officers, `New reported email ${id} is pending review.`, '/security/reports')
      })
      return { simulated: false, reportId: id }
    },
    backend: (a) => apiFetch<ReportInboxEmailResult>('POST', '/api/inbox/report', a),
  }),
}
