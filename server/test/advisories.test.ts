// UC28 advisories: draft, publish (audience notifications), update keeps acks, acknowledgments.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AS, setup } from './helpers'

const input = {
  title: 'Phishing kit targeting payroll portals',
  severity: 'High',
  audience: ['General Users'],
  summary: 'A phishing kit is cloning the payroll portal login page to steal credentials.',
  details: '## What is happening\nLookalike payroll pages are being sent by email.',
  actions: ['Only sign in from the bookmarked portal link', ' '],
  references: [],
  effectiveDate: new Date().toISOString(),
  requireAck: true,
}

test('UC28 publish: id, audience-only notifications, audit', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/advisories/save', AS.officer, { ...input, status: 'Published' })
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'ADV-22')
  const adv = (await state(AS.general)).advisories.find((a) => a.id === 'ADV-22')
  assert.equal(adv?.status, 'Published')
  assert.deepEqual(adv?.actions, ['Only sign in from the bookmarked portal link'])
  const generalActive = (await state(AS.admin)).users.filter((u) => u.role === 'general' && u.status === 'Active').length
  assert.equal(count("notifications WHERE text = 'New high severity advisory: Phishing kit targeting payroll portals'"), generalActive)
  assert.equal(count("notifications WHERE recipient = 'rokafor' AND text LIKE 'New high%'"), 0)
  assert.equal(count("audit_log WHERE event_type = 'Advisory Published' AND target = 'ADV-22'"), 1)
})

test('UC28 drafts: title only, hidden from non-officers, no notifications', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/advisories/save', AS.officer, { ...input, summary: '', status: 'Draft' })
  assert.equal(r.status, 200)
  assert.ok(!(await state(AS.general)).advisories.some((a) => a.id === r.json.id))
  assert.equal(count("notifications WHERE text LIKE 'New high%'"), 0)
  assert.equal((await post('/api/advisories/save', AS.officer, { ...input, summary: '', status: 'Published' })).json.error?.field, 'summary')
  assert.equal((await post('/api/advisories/save', AS.trainer, { ...input, status: 'Draft' })).status, 403)
})

test('UC28 update keeps acknowledgments and author; acknowledge is idempotent', async () => {
  const { post, state } = await setup()
  // ADV-21 is seeded with 2 acks, requires acknowledgment.
  assert.equal((await post('/api/advisories/acknowledge', AS.general, { id: 'ADV-21' })).status, 200)
  assert.equal((await post('/api/advisories/acknowledge', AS.general, { id: 'ADV-21' })).status, 200)
  let adv = (await state(AS.officer)).advisories.find((a) => a.id === 'ADV-21')
  assert.deepEqual(adv?.acks, ['bfinch', 'tnguyen', AS.general])
  await post('/api/advisories/save', 'sbello', { ...input, id: 'ADV-21', title: 'Critical browser update required now', status: 'Published', notify: false })
  adv = (await state(AS.officer)).advisories.find((a) => a.id === 'ADV-21')
  assert.equal(adv?.title, 'Critical browser update required now')
  assert.equal(adv?.author, 'rokafor')
  assert.equal(adv?.acks.length, 3)
  // ADV-18 does not require acknowledgment.
  assert.equal((await post('/api/advisories/acknowledge', AS.general, { id: 'ADV-18' })).status, 400)
})
