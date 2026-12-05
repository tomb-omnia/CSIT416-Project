// Cross-area flows that span several units: what a demo walks through end to end.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AS, setup } from './helpers'

const reason = 'Hosts a fake university login page used in a credential phishing campaign against staff.'

test('UC20 -> UC16: a newly blocked domain makes link scans Malicious', async () => {
  const { post } = await setup()
  const before = await post<{ verdict: string }>('/api/scans/link', AS.general, { url: 'https://new-campaign-site.com/login' })
  assert.equal(before.json.verdict, 'Safe')
  await post('/api/email/blocklist', AS.officer, { domain: 'new-campaign-site.com', reason })
  const after = await post<{ verdict: string }>('/api/scans/link', AS.general, { url: 'https://new-campaign-site.com/login' })
  assert.equal(after.json.verdict, 'Malicious')
})

test('UC15 -> UC19 -> UC27: report, classify, investigate, close; reporter sees Resolved', async () => {
  const { post, state, count } = await setup()
  const content = 'From: IT <it@helpdesk-reset.net>\nSubject: Reset now\n\nYour password expires. Reset at http://helpdesk-reset.net/reset today please.'
  const { json: rep } = await post<{ id: string }>('/api/email/reports', AS.general, { sender: 'it@helpdesk-reset.net', subject: 'Reset now', content })
  assert.equal((await post('/api/email/reports/classify', AS.officer, { id: rep.id, classification: 'Phishing', notes: '' })).status, 200)
  const { json: inv } = await post<{ id: string }>('/api/investigations', AS.officer, {
    title: 'Helpdesk reset lure',
    severity: 'High',
    description: 'Fake password reset emails from helpdesk-reset.net reported by staff.',
    reportId: rep.id,
  })
  assert.match(inv.id, /^CASE-\d{4}$/)
  const close = await post('/api/investigations/close', AS.officer, {
    id: inv.id,
    resolution: 'Domain blocked, emails purged, affected users reset their passwords and were reminded to report.',
  })
  assert.equal(close.status, 200)
  const mine = (await state(AS.general)).reports.find((r) => r.id === rep.id)
  assert.equal(mine?.status, 'Resolved')
  assert.ok(count("notifications WHERE recipient = ? AND link = '/my-reports'", AS.general) >= 2, 'classified + closed notifications')
  assert.equal(count("audit_log WHERE event_type = 'Investigation Closed' AND target = ?", inv.id), 1)
})

test('changes persist across a new snapshot and are visible to the right roles only', async () => {
  const { post, state } = await setup()
  await post('/api/email/blocklist', AS.officer, { domain: 'persist-check.com', reason })
  assert.ok((await state(AS.admin)).audit.some((a) => a.eventType === 'Domain Blocked' && a.target === 'persist-check.com'))
  assert.equal((await state(AS.officer)).audit.length, 0)
})

// Knowledge Base articles link to these, so they are not limited to General Users.
test('every signed-in role can report and scan an attachment; signed-out requests cannot', async () => {
  const { post } = await setup()
  const content = 'From: Someone <a@lure.example>. Please sign in right away to keep your account open today.'
  const incident = { incidentType: 'Phone Call', phone: '(201) 555-0123', occurredAt: new Date(Date.now() - 3_600_000).toISOString(), description: 'Caller asked for my password to fix a mailbox problem.' }
  for (const [role, user] of Object.entries(AS)) {
    assert.equal((await post('/api/email/reports', user, { sender: `${role}@lure.example`, subject: 'Hello', content })).status, 200, role)
    assert.equal((await post('/api/incidents', user, incident)).status, 200, role)
    assert.equal((await post('/api/scans/attachment', user, { name: 'invoice.pdf.exe', size: 2048 })).status, 200, role)
  }
  assert.equal((await post('/api/email/reports', null, { sender: 'a@lure.example', subject: 'Hello', content })).status, 401)
  assert.equal((await post('/api/incidents', null, incident)).status, 401)
  assert.equal((await post('/api/scans/attachment', null, { name: 'a.exe', size: 1 })).status, 401)
})
