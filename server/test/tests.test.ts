// UC21 Create Phishing Test and UC24 Analyze Phishing Test Results.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TEST_MESSAGES } from '../../src/api/contracts/tests'
import { testStats, testSummaryText } from '../../src/lib/testSummary'
import { AS, setup } from './helpers'

const base = { templateId: 'T1', subject: 'Your mailbox is almost full', groupIds: ['G-FIN'], mode: 'now' as const }

test('UC21 send now: active members only, results created, sequential id, audit', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string; status: string; recipients: number }>('/api/tests', AS.officer, { ...base, name: 'Finance Quota Test' })
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'PT-304')
  assert.equal(r.json.status, 'Sent')
  // G-FIN: jmorales, bfinch (Active), eokoro (Locked) -> 2 active recipients.
  assert.equal(r.json.recipients, 2)
  const t = (await state(AS.officer)).tests.find((x) => x.id === 'PT-304')
  assert.deepEqual(t?.results.map((x) => x.username).sort(), ['bfinch', 'jmorales'])
  assert.equal(count("audit_log WHERE event_type = 'Phishing Test Created' AND target = 'Finance Quota Test' AND new_value = 'Sent, 2 recipient(s)'"), 1)
})

test('UC21 duplicate name (case-insensitive), no active users, schedule and draft alternates', async () => {
  const { post, state } = await setup()
  const dup = await post('/api/tests', AS.officer, { ...base, name: 'q3 mailbox quota test' })
  assert.equal(dup.status, 409)
  assert.equal(dup.json.error?.message, 'This test name is already in use.')
  const empty = await post('/api/tests', AS.officer, { ...base, name: 'Interns', groupIds: ['G-ARC'] })
  assert.equal(empty.json.error?.message, TEST_MESSAGES.noActive)
  const past = await post('/api/tests', AS.officer, { ...base, name: 'Later', mode: 'schedule', sendAt: new Date(Date.now() - 60_000).toISOString() })
  assert.equal(past.json.error?.field, 'sendAt')
  const later = await post<{ status: string }>('/api/tests', AS.officer, { ...base, name: 'Later', mode: 'schedule', sendAt: new Date(Date.now() + 86_400_000).toISOString() })
  assert.equal(later.json.status, 'Scheduled')
  const draft = await post<{ id: string; status: string }>('/api/tests', AS.officer, { ...base, name: 'Email down', emailFailed: true })
  assert.equal(draft.json.status, 'Draft')
  assert.equal((await state(AS.officer)).tests.find((t) => t.id === draft.json.id)?.results.length, 0)
  assert.equal((await post('/api/tests', AS.trainer, { ...base, name: 'Trainer test' })).status, 403)
})

test('UC24 summary: recomputed from results, saved, audited; officers and trainers only', async () => {
  const { post, state, count } = await setup()
  assert.equal((await post('/api/tests/summary', AS.trainer, { testId: 'PT-301' })).status, 200)
  const t = (await state(AS.trainer)).tests.find((x) => x.id === 'PT-301')!
  const stats = testStats(t.results)
  assert.equal(t.summaries[0].text, testSummaryText(stats))
  assert.equal(t.summaries[0].failureRate, stats.failRate)
  assert.equal(count("audit_log WHERE event_type = 'Test Analysis Saved' AND target = 'Q3 Mailbox Quota Test'"), 1)
  assert.equal((await post('/api/tests/summary', AS.officer, { testId: 'PT-302' })).status, 404)
  assert.equal((await post('/api/tests/summary', AS.general, { testId: 'PT-301' })).status, 403)
})
