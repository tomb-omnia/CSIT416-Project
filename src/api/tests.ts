// UC21 Create Phishing Test and UC24 Analyze Phishing Test Results. Server: server/routes/tests.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import { TEST_MESSAGES, type CreateTestArgs, type CreateTestResult, type SaveSummaryArgs } from './contracts/tests'
import { nowIso } from '../lib/dates'
import { nextSeqId, uid } from '../lib/ids'
import { testStats, testSummaryText } from '../lib/testSummary'
import * as V from '../lib/validators'
import { pushAudit } from '../store/draftHelpers'
import type { PhishingTest } from '../store/types'

export const tests = {
  /** UC21: recipients are the active members of the chosen groups. */
  create: defineAction<CreateTestArgs, CreateTestResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const nameErr = V.testName(a.name, s.tests.map((t) => t.name))
      if (nameErr) throw new ApiError(nameErr === 'This test name is already in use.' ? 'DUPLICATE' : 'VALIDATION', nameErr, 'name')
      const tpl = s.templates.find((t) => t.id === a.templateId)
      if (!tpl) throw new ApiError('VALIDATION', TEST_MESSAGES.template, 'templateId')
      const active = new Set(s.users.filter((u) => u.status === 'Active').map((u) => u.username))
      const recipients = [...new Set(s.groups.filter((g) => a.groupIds.includes(g.id)).flatMap((g) => g.members))].filter((u) => active.has(u))
      if (!recipients.length) throw new ApiError('VALIDATION', a.groupIds.length ? TEST_MESSAGES.noActive : TEST_MESSAGES.groups, 'groupIds')
      const status: PhishingTest['status'] = a.mode === 'now' ? (a.emailFailed ? 'Draft' : 'Sent') : 'Scheduled'
      const id = nextSeqId('PT', s.tests.map((t) => t.id), 3)
      const at = nowIso()
      const name = a.name.trim()
      ctx.mutate((d) => {
        d.tests.unshift({
          id, name, templateId: a.templateId, subject: a.subject, groupIds: a.groupIds, status,
          sendAt: a.mode === 'now' ? at : new Date(a.sendAt!).toISOString(), createdBy: me.username, createdAt: at,
          results: status === 'Sent' ? recipients.map((u) => ({ username: u, received: true, opened: false, clicked: false, reported: false })) : [], summaries: [],
        })
        if (status === 'Sent') {
          const sender = `${tpl.fromName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'alerts'}@montclair-support.co`
          for (const recipient of recipients) {
            d.inbox.unshift({
              id: nextSeqId('INB', d.inbox.map((m) => m.id), 4),
              recipient,
              sender,
              fromName: tpl.fromName,
              subject: a.subject,
              body: tpl.body,
              receivedAt: at,
              read: false,
              kind: 'phishing_test',
              phishingTestId: id,
              purged: false,
            })
          }
        }
        pushAudit(d, me, 'Phishing Test Created', name, { newValue: `${status}, ${recipients.length} recipient(s)` })
      })
      return { id, status, recipients: recipients.length }
    },
    backend: (a) => apiFetch<CreateTestResult>('POST', '/api/tests', a),
  }),

  /** UC24: save a failure-rate summary computed from the test's results. */
  saveSummary: defineAction<SaveSummaryArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const t = ctx.getState().tests.find((x) => x.id === a.testId)
      if (!t || t.status !== 'Sent') throw new ApiError('NOT_FOUND', TEST_MESSAGES.notSent)
      const stats = testStats(t.results)
      const summary = { id: uid('SUM'), at: nowIso(), by: me.username, failureRate: stats.failRate, text: testSummaryText(stats) }
      ctx.mutate((s) => {
        s.tests.find((x) => x.id === t.id)?.summaries.unshift(summary)
        pushAudit(s, me, 'Test Analysis Saved', t.name, { newValue: `Failure rate ${stats.failRate}%` })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/tests/summary', a)
    },
  }),
}
