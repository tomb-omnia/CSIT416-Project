// Reference area tests: UC15, UC19, UC20, notifications, login. Copy this shape for each unit.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EMAIL_MESSAGES } from '../../src/api/contracts/email'
import { AS, setup } from './helpers'

const content = 'From: Someone <a@paypa1.com>\nSubject: hello\n\nPlease sign in at http://paypa1.com/login right away today.'

test('UC15 submit: creates a Pending Review report, scans it, notifies officers', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/email/reports', AS.general, { sender: 'a@paypa1.com', subject: 'Hello', content })
  assert.equal(r.status, 200)
  assert.match(r.json.id, /^\d{8}$/)
  const mine = (await state(AS.general)).reports.find((x) => x.id === r.json.id)
  assert.equal(mine?.status, 'Pending Review')
  assert.equal(mine?.kind === 'email' && mine.scan, 'Malicious')
  assert.equal(count("notifications WHERE text = ?", `New reported email ${r.json.id} is pending review.`), 2)
})

test('UC15 8A2 duplicate (same sender + subject, any case) is rejected by the database key', async () => {
  const { post } = await setup()
  await post('/api/email/reports', AS.general, { sender: 'a@paypa1.com', subject: 'Hello', content })
  const dup = await post('/api/email/reports', AS.general, { sender: 'A@PAYPA1.com ', subject: ' hello', content })
  assert.equal(dup.status, 409)
  assert.equal(dup.json.error?.code, 'DUPLICATE')
  assert.equal(dup.json.error?.message, EMAIL_MESSAGES.duplicate)
})

test('UC15 validation and role checks', async () => {
  const { post } = await setup()
  const bad = await post('/api/email/reports', AS.general, { sender: 'not-an-email', subject: 'Hello', content })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error?.field, 'sender')
  const officer = await post('/api/email/reports', AS.officer, { sender: 'a@b.com', subject: 'Hello', content })
  assert.equal(officer.status, 403)
  const anon = await post('/api/email/reports', null, { sender: 'a@b.com', subject: 'Hello', content })
  assert.equal(anon.status, 401)
})

test('UC19 classify: status, audit, reporter notification; second classify conflicts', async () => {
  const { post, state, count } = await setup()
  const r = await post('/api/email/reports/classify', AS.officer, { id: '40318822', classification: 'Phishing', notes: 'Lookalike domain' })
  assert.equal(r.status, 200)
  const rep = (await state(AS.officer)).reports.find((x) => x.id === '40318822')
  assert.equal(rep?.status, 'Classified - Phishing')
  assert.equal(count("audit_log WHERE event_type = 'Report Classified' AND target = '40318822'"), 1)
  assert.equal(count("notifications WHERE recipient = 'bfinch' AND text LIKE 'Your report (40318822)%'"), 1)
  const again = await post('/api/email/reports/classify', 'sbello', { id: '40318822', classification: 'Spam', notes: '' })
  assert.equal(again.status, 409)
  assert.equal(again.json.error?.message, EMAIL_MESSAGES.alreadyClassified)
})

test('UC19 notify:false (Demo Controls notification failure) saves without notifying', async () => {
  const { post, count } = await setup()
  await post('/api/email/reports/classify', AS.officer, { id: '40318907', classification: 'Spam', notes: '', notify: false })
  assert.equal(count("notifications WHERE text LIKE 'Your report (40318907)%'"), 0)
})

test('UC19 3A1 seeded conflict: opening it shows another officer classified it', async () => {
  const { post, state } = await setup()
  const r = await post('/api/email/reports/open', AS.officer, { id: '40319233' })
  assert.equal(r.status, 409)
  const rep = (await state(AS.officer)).reports.find((x) => x.id === '40319233')
  assert.equal(rep?.status, 'Classified - Phishing')
  assert.equal(rep?.kind === 'email' && rep.classifiedBy, 'sbello')
  assert.equal((await post('/api/email/reports/open', AS.officer, { id: '40318822' })).status, 200)
})

test('UC20 add / duplicate / remove', async () => {
  const { post, state, count } = await setup()
  const reason = 'Hosts a fake university login page used in a credential phishing campaign against staff.'
  const ok = await post('/api/email/blocklist', AS.officer, { domain: 'Evil-Login.com', reason })
  assert.equal(ok.status, 200)
  assert.ok((await state(AS.general)).blocklist.some((b) => b.domain === 'evil-login.com'))
  const dup = await post('/api/email/blocklist', AS.officer, { domain: 'evil-login.com', reason })
  assert.equal(dup.json.error?.code, 'DUPLICATE')
  assert.equal(dup.json.error?.message, 'This domain is already on the blocklist.')
  const short = await post('/api/email/blocklist', AS.officer, { domain: 'other.com', reason: 'too short' })
  assert.equal(short.json.error?.field, 'reason')
  assert.equal((await post('/api/email/blocklist', AS.general, { domain: 'x.com', reason })).status, 403)
  assert.equal((await post('/api/email/blocklist/remove', AS.officer, { domain: 'evil-login.com' })).status, 200)
  assert.equal(count("audit_log WHERE event_type IN ('Domain Blocked', 'Domain Unblocked') AND target = 'evil-login.com'"), 2)
})

test('notifications: mark read only touches your own', async () => {
  const { post, state, count } = await setup()
  await post('/api/notifications/read', AS.officer, { id: 'N1' }) // N1 belongs to jmorales
  assert.equal(count("notifications WHERE id = 'N1' AND read = 0"), 1)
  await post('/api/notifications/read-all', AS.general)
  assert.ok((await state(AS.general)).notifications.every((n) => n.read))
})

test('login: typed general username, fallback to demo general, demo buttons; writes activity', async () => {
  const { post, count } = await setup()
  assert.equal((await post<{ username: string }>('/api/auth/login', null, { username: 'BFinch' })).json.username, 'bfinch')
  assert.equal((await post<{ username: string }>('/api/auth/login', null, { username: 'rokafor' })).json.username, AS.general)
  assert.equal((await post<{ username: string }>('/api/auth/login', null, { username: 'rokafor', demo: true })).json.username, 'rokafor')
  assert.equal(count("activity_log WHERE type = 'Login' AND username = 'rokafor'") >= 1, true)
})
