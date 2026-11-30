// UC16 Scan Link, UC17 Scan Attachments, UC31 Verify Email Sender.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AS, setup } from './helpers'

test('UC16 link verdicts use the database blocklist and are saved to history', async () => {
  const { post, state } = await setup()
  const bad = await post<{ verdict: string }>('/api/scans/link', AS.general, { url: 'https://docs-share-portal.info/view' })
  assert.equal(bad.json.verdict, 'Malicious')
  const ok = await post<{ verdict: string }>('/api/scans/link', AS.general, { url: 'https://portal.montclair.edu/home' })
  assert.equal(ok.json.verdict, 'Safe')
  // Newly blocked domain is picked up immediately.
  await post('/api/email/blocklist', AS.officer, { domain: 'newly-bad.com', reason: 'Credential harvesting page impersonating the university single sign-on portal.' })
  assert.equal((await post<{ verdict: string }>('/api/scans/link', AS.general, { url: 'https://newly-bad.com/login' })).json.verdict, 'Malicious')
  const history = (await state(AS.general)).scans
  assert.equal(history[0].target, 'https://newly-bad.com/login')
  assert.equal(history.filter((s) => s.kind === 'Link').length, 4)
})

test('UC16 validation and role check', async () => {
  const { post } = await setup()
  assert.equal((await post('/api/scans/link', AS.general, { url: 'ftp://x' })).json.error?.field, 'link')
  assert.equal((await post('/api/scans/link', AS.officer, { url: 'https://example.com/a' })).status, 403)
})

test('UC17 attachment: name and size only; double extension is malicious', async () => {
  const { post, state } = await setup()
  const r = await post<{ verdict: string }>('/api/scans/attachment', AS.general, { name: 'invoice.pdf.exe', size: 2048 })
  assert.equal(r.json.verdict, 'Malicious')
  assert.equal((await post<{ verdict: string }>('/api/scans/attachment', AS.general, { name: 'payroll-protected.zip', size: 100 })).json.verdict, 'Password-protected')
  assert.equal((await post('/api/scans/attachment', AS.general, { name: 'notes.txt', size: 100 })).json.error?.field, 'file')
  assert.equal((await post('/api/scans/attachment', AS.general, { name: 'big.pdf', size: 30 * 1024 * 1024 })).json.error?.field, 'file')
  assert.equal((await state(AS.general)).scans[0].target, 'payroll-protected.zip')
})

test('UC31 verify sender: verdicts, saved unless save is false', async () => {
  const { post, state } = await setup()
  const blocked = await post<{ result: string }>('/api/verify/sender', AS.general, { email: 'x@montclair-edu.co', save: true })
  assert.equal(blocked.json.result, 'Known Malicious Sender')
  const fine = await post<{ result: string }>('/api/verify/sender', AS.general, { email: 'payroll@montclair.edu', save: false })
  assert.equal(fine.json.result, 'No Known threats detected')
  const v = (await state(AS.general)).verifications
  assert.equal(v.length, 2)
  assert.equal(v[0].email, 'x@montclair-edu.co')
  assert.equal((await post('/api/verify/sender', AS.general, { email: 'not an email', save: true })).json.error?.field, 'email')
  assert.equal((await post('/api/verify/sender', AS.trainer, { email: 'a@b.com', save: true })).status, 403)
})
