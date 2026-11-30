// UC27 Investigate Phishing Incident.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLOSE_NOTICE, INVESTIGATION_MESSAGES } from '../../src/lib/investigations'
import type { DemoState } from '../../src/store/types'
import { AS, setup } from './helpers'

const caseOf = (s: DemoState, id: string) => s.investigations.find((c) => c.id === id)!

test('UC27 open from a report: sequential id, prefilled indicators and reporter, timeline, audit', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/investigations', AS.officer, { title: 'Docs share phishing', severity: 'High', description: 'Fake document portal asking for work credentials.', reportId: '40319341' })
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'CASE-0423')
  const c = caseOf(await state(AS.officer), r.json.id)
  assert.equal(c.status, 'Open')
  assert.deepEqual(c.reportIds, ['40319341'])
  assert.deepEqual(c.affectedUsers, [{ username: 'jmorales', relation: 'Reported' }])
  assert.deepEqual(c.indicators.map((i) => i.kind), ['Sender', 'Domain'])
  assert.equal(c.timeline[0].text, 'Investigation opened from report 40319341.')
  assert.equal(count("audit_log WHERE event_type = 'Investigation Opened' AND target = ?", r.json.id), 1)
})

test('UC27 open: validation and role', async () => {
  const { post } = await setup()
  assert.equal((await post('/api/investigations', AS.officer, { title: 'x', severity: 'High', description: 'Long enough description here.' })).json.error?.field, 'title')
  assert.equal((await post('/api/investigations', AS.general, { title: 'Valid title', severity: 'High', description: 'Long enough description here.' })).status, 403)
})

test('UC27 findings: note required, optional status change recorded on the timeline', async () => {
  const { post, state, count } = await setup()
  assert.equal((await post('/api/investigations/findings', AS.officer, { id: 'CASE-0422', note: '' })).json.error?.message, INVESTIGATION_MESSAGES.findingsRequired)
  await post('/api/investigations/findings', AS.officer, { id: 'CASE-0422', note: 'Three staff confirmed receiving the texts.', status: '' })
  let c = caseOf(await state(AS.officer), 'CASE-0422')
  assert.equal(c.status, 'Open', '9A1 keeps the current status')
  await post('/api/investigations/findings', AS.officer, { id: 'CASE-0422', note: 'Sender number blocked at the carrier.', status: 'Contained' })
  c = caseOf(await state(AS.officer), 'CASE-0422')
  assert.equal(c.status, 'Contained')
  assert.ok(c.timeline.some((t) => t.text === 'Status changed from Open to Contained.'))
  assert.ok(c.timeline.some((t) => !t.auto && t.text.startsWith('Findings: ')))
  assert.equal(count("audit_log WHERE event_type = 'Investigation Updated' AND old_value = 'Open' AND new_value = 'Contained'"), 1)
  assert.equal((await post('/api/investigations/findings', AS.officer, { id: 'CASE-0422', note: 'Trying to close via findings.', status: 'Closed' })).json.error?.field, 'status')
})

test('UC27 link report: exists, not already linked, 8 digits', async () => {
  const { post, state } = await setup()
  assert.equal((await post('/api/investigations/link-report', AS.officer, { id: 'CASE-0422', reportId: '123' })).json.error?.field, 'reportId')
  assert.equal((await post('/api/investigations/link-report', AS.officer, { id: 'CASE-0422', reportId: '99999999' })).json.error?.message, INVESTIGATION_MESSAGES.reportNotFound)
  assert.equal((await post('/api/investigations/link-report', AS.officer, { id: 'CASE-0422', reportId: '52044951' })).status, 200)
  assert.equal((await post('/api/investigations/link-report', AS.officer, { id: 'CASE-0422', reportId: '52044951' })).json.error?.message, INVESTIGATION_MESSAGES.alreadyLinked)
  assert.deepEqual(caseOf(await state(AS.officer), 'CASE-0422').reportIds, ['52044951'])
})

test('UC27 severity, indicators, affected users', async () => {
  const { post, state } = await setup()
  await post('/api/investigations/severity', AS.officer, { id: 'CASE-0422', severity: 'Critical' })
  assert.equal((await post('/api/investigations/indicators', AS.officer, { id: 'CASE-0422', kind: 'Phone', value: '(201) 555-0100' })).status, 200)
  assert.equal((await post('/api/investigations/indicators', AS.officer, { id: 'CASE-0422', kind: 'Phone', value: '(201) 555-0100' })).json.error?.code, 'DUPLICATE')
  assert.equal((await post('/api/investigations/affected-users', AS.officer, { id: 'CASE-0422', username: 'imensah', relation: 'Received' })).status, 200)
  assert.equal((await post('/api/investigations/affected-users', AS.officer, { id: 'CASE-0422', username: 'imensah', relation: 'Received' })).json.error?.message, INVESTIGATION_MESSAGES.duplicateUser)
  assert.equal((await post('/api/investigations/affected-users', AS.officer, { id: 'CASE-0422', username: 'rokafor', relation: 'Received' })).json.error?.field, 'username', 'only general users')
  let c = caseOf(await state(AS.officer), 'CASE-0422')
  assert.equal(c.severity, 'Critical')
  const ind = c.indicators[0]
  assert.equal((await post('/api/investigations/indicators/remove', AS.officer, { id: 'CASE-0422', indicatorId: ind.id })).status, 200)
  c = caseOf(await state(AS.officer), 'CASE-0422')
  assert.equal(c.indicators.length, 0)
  assert.ok(c.timeline.some((t) => t.text === 'Severity changed to Critical.'))
})

test('UC27 remedial request notifies every trainer with the clicked users prefilled', async () => {
  const { post, count } = await setup()
  assert.equal((await post('/api/investigations/remedial', AS.officer, { id: 'CASE-0417' })).status, 200)
  assert.equal(count('notifications WHERE text = ? AND link = ?', 'Remedial training requested for dyamamoto (case CASE-0417).', '/training/remedial?users=dyamamoto'), 2)
  assert.equal((await post('/api/investigations/remedial', AS.officer, { id: 'CASE-0422' })).json.error?.message, INVESTIGATION_MESSAGES.noAffectedUsers)
})

test('UC27 close: resolution length, linked reports Resolved, reporters notified, then read-only', async () => {
  const { post, state, count } = await setup()
  assert.equal((await post('/api/investigations/close', AS.officer, { id: 'CASE-0417', resolution: 'too short' })).json.error?.field, 'resolution')
  const resolution = 'Domain blocked, emails purged, affected user reset password and completed remedial training.'
  assert.equal((await post('/api/investigations/close', AS.officer, { id: 'CASE-0417', resolution })).status, 200)
  const s = await state(AS.officer)
  assert.equal(caseOf(s, 'CASE-0417').status, 'Closed')
  assert.equal(caseOf(s, 'CASE-0417').resolution, resolution)
  assert.equal(s.reports.find((x) => x.id === '40318822')?.status, 'Resolved')
  assert.equal(count('notifications WHERE recipient = ? AND text = ?', 'bfinch', CLOSE_NOTICE), 1)
  assert.equal(count("audit_log WHERE event_type = 'Investigation Closed' AND old_value = 'In Progress'"), 1)
  const after = await post('/api/investigations/severity', AS.officer, { id: 'CASE-0417', severity: 'Low' })
  assert.equal(after.status, 409)
  assert.equal(after.json.error?.message, INVESTIGATION_MESSAGES.closed)
  assert.equal((await post('/api/investigations/severity', AS.officer, { id: 'CASE-9999', severity: 'Low' })).status, 404)
})
