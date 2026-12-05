// UC18 Purge Malicious Emails.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PURGE_MESSAGES, PURGE_NOTICE, PURGED_STATUS } from '../../src/lib/purge'
import { AS, setup } from './helpers'

const reason = 'Confirmed credential phishing campaign'

test('UC18 purge: marks mailbox rows, resolves matching reports, notifies reporters once, audits', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ emails: number; inboxes: number; resolvedReportIds: string[] }>('/api/purge', AS.officer, { ids: ['M1', 'M2'], criteria: 'criteria: rnicrosoft-support.net', reason })
  assert.equal(r.status, 200)
  assert.equal(r.json.emails, 2)
  assert.equal(r.json.inboxes, 10)
  assert.deepEqual(r.json.resolvedReportIds, ['40318822'])
  const s = await state(AS.officer)
  assert.ok(s.mailbox.filter((m) => ['M1', 'M2'].includes(m.id)).every((m) => m.purged))
  assert.equal(s.reports.find((x) => x.id === '40318822')?.status, PURGED_STATUS)
  assert.equal(count('notifications WHERE recipient = ? AND text = ?', 'bfinch', PURGE_NOTICE), 1)
  assert.equal(count("audit_log WHERE event_type = 'Email Purged' AND result = 'Success' AND new_value LIKE '2 email(s), 10 inbox(es).%'"), 1)
})

test('UC18 9A1 partial: failed emails stay unpurged, audit result Failure, retry purges them', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ emails: number }>('/api/purge', AS.officer, { ids: ['M3', 'M4'], failedIds: ['M4'], criteria: 'criteria: x', reason })
  assert.equal(r.json.emails, 1)
  let s = await state(AS.officer)
  assert.equal(s.mailbox.find((m) => m.id === 'M3')?.purged, true)
  assert.equal(s.mailbox.find((m) => m.id === 'M4')?.purged, false)
  assert.equal(count("audit_log WHERE event_type = 'Email Purged' AND result = 'Failure'"), 1)
  const retry = await post<{ emails: number }>('/api/purge', AS.officer, { ids: ['M4'], criteria: 'criteria: x', reason })
  assert.equal(retry.json.emails, 1)
  s = await state(AS.officer)
  assert.equal(s.mailbox.find((m) => m.id === 'M4')?.purged, true)
})

test('UC18 validation, already purged, and role checks', async () => {
  const { post } = await setup()
  assert.equal((await post('/api/purge', AS.officer, { ids: [], criteria: 'c', reason })).json.error?.message, PURGE_MESSAGES.selectOne)
  assert.equal((await post('/api/purge', AS.officer, { ids: ['M1'], criteria: 'c', reason: 'short' })).json.error?.field, 'reason')
  assert.equal((await post('/api/purge', AS.general, { ids: ['M1'], criteria: 'c', reason })).status, 403)
  await post('/api/purge', AS.officer, { ids: ['M5'], criteria: 'c', reason })
  const again = await post('/api/purge', 'sbello', { ids: ['M5'], criteria: 'c', reason })
  assert.equal(again.status, 409)
  assert.equal(again.json.error?.message, PURGE_MESSAGES.alreadyPurged)
})

test('UC18 notify:false (Demo Controls notification failure) purges without notifying', async () => {
  const { post, count } = await setup()
  await post('/api/purge', AS.officer, { ids: ['M3'], criteria: 'c', reason, notify: false })
  assert.equal(count('notifications WHERE text = ?', PURGE_NOTICE), 0)
})

test('UC15 to UC18: a newly reported email can be found and purged', async () => {
  const { post, state } = await setup()
  const content = 'From: Someone <a@new-lure.example>. Please sign in right away to keep your account open today.'
  const { json } = await post<{ id: string }>('/api/email/reports', AS.general, { sender: 'a@new-lure.example', subject: 'Brand new lure', content })
  const mail = (await state(AS.officer)).mailbox.find((m) => m.sender === 'a@new-lure.example')
  assert.equal(mail?.inboxes, 1)
  const r = await post<{ resolvedReportIds: string[] }>('/api/purge', AS.officer, { ids: [mail!.id], criteria: 'criteria: new-lure.example', reason })
  assert.deepEqual(r.json.resolvedReportIds, [json.id])
})
