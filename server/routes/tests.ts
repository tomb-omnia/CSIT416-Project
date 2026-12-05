// UC21 Create Phishing Test and UC24 Analyze Phishing Test Results. Pattern: routes/email.ts.

import { Hono } from 'hono'
import { TEST_MESSAGES, type CreateTestArgs, type CreateTestResult, type SaveSummaryArgs } from '../../src/api/contracts/tests'
import * as V from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import { uid } from '../../src/lib/ids'
import { testStats, testSummaryText } from '../../src/lib/testSummary'
import type { PhishingTest } from '../../src/store/types'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, duplicate, notFound } from '../lib/errors'
import { nextId, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { groupsTable, testsTable, usersTable } from '../tables'

export function testsRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // UC21: create and send / schedule a test. Recipients are the active members of the groups.
  r.post('/', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<CreateTestArgs>(c)
    const name = (a.name ?? '').trim()
    check(V.testSubject(a.subject ?? ''), 'subject')
    if (a.mode === 'schedule') check(V.sendTime(a.sendAt ?? ''), 'sendAt')
    const out = tx(db, (): CreateTestResult => {
      const nameErr = V.testName(a.name ?? '', loadItems(db, testsTable).map((t) => t.name))
      if (nameErr) throw nameErr === 'This test name is already in use.' ? duplicate(nameErr, 'name') : badRequest(nameErr, 'name')
      if (!a.templateId || !db.prepare('SELECT 1 FROM templates WHERE id = ?').get(a.templateId)) throw badRequest(TEST_MESSAGES.template, 'templateId')
      const groupIds = a.groupIds ?? []
      if (!groupIds.length) throw badRequest(TEST_MESSAGES.groups, 'groupIds')
      const active = new Set(loadItems(db, usersTable, "status = 'Active'").map((u) => u.username))
      const recipients = [...new Set(loadItems(db, groupsTable).filter((g) => groupIds.includes(g.id)).flatMap((g) => g.members))].filter((u) => active.has(u))
      if (!recipients.length) throw badRequest(TEST_MESSAGES.noActive, 'groupIds')
      const status: PhishingTest['status'] = a.mode === 'now' ? (a.emailFailed ? 'Draft' : 'Sent') : 'Scheduled'
      const id = nextId(db, 'phishing_tests', 'id', 'PT', 3)
      insertItem(db, testsTable, {
        id,
        name,
        templateId: a.templateId,
        subject: a.subject,
        groupIds,
        status,
        sendAt: a.mode === 'now' ? nowIso() : new Date(a.sendAt!).toISOString(),
        createdBy: me.username,
        createdAt: nowIso(),
        results: status === 'Sent' ? recipients.map((u) => ({ username: u, received: true, opened: false, clicked: false, reported: false })) : [],
        summaries: [],
      })
      writeAudit(db, me, 'Phishing Test Created', name, { newValue: `${status}, ${recipients.length} recipient(s)` })
      return { id, status, recipients: recipients.length }
    })
    return c.json<CreateTestResult>(out)
  })

  // UC24: save a summary; the text is recomputed from the stored results.
  r.post('/summary', async (c) => {
    const me = requireRole(c.var.viewer, 'officer', 'trainer')
    const a = await body<SaveSummaryArgs>(c)
    tx(db, () => {
      const t = loadItems(db, testsTable, 'id = ?', a.testId)[0]
      if (!t || t.status !== 'Sent') throw notFound(TEST_MESSAGES.notSent)
      const stats = testStats(t.results)
      const summary = { id: uid('SUM'), at: nowIso(), by: me.username, failureRate: stats.failRate, text: testSummaryText(stats) }
      db.prepare('UPDATE phishing_tests SET summaries = ? WHERE id = ?').run(JSON.stringify([summary, ...t.summaries]), t.id)
      writeAudit(db, me, 'Test Analysis Saved', t.name, { newValue: `Failure rate ${stats.failRate}%` })
    })
    return c.json({ ok: true })
  })

  return r
}
