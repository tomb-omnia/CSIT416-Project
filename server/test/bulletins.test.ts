// UC25 bulletins: draft, publish (from draft and from a case), notify, retire.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BULLETIN_MESSAGES } from '../../src/api/contracts/bulletins'
import { daysAhead } from '../../src/lib/dates'
import { AS, setup } from './helpers'

const input = {
  headline: 'Fake toll payment texts',
  threatType: 'Text/SMS',
  lookFor: 'Texts saying you owe an unpaid toll with a link to pay right away.',
  whatToDo: 'Do not tap the link. Report the text and delete it.',
  sampleSender: '',
  sampleSubject: '',
  sampleLink: 'http://toll-pay-now.top',
  expiresAt: daysAhead(10),
  banner: true,
}

test('UC25 publish: new id, front of the list, all active users notified, audited', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/bulletins/publish', AS.officer, input)
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'BUL-13')
  const s = await state(AS.general)
  assert.equal(s.bulletins[0].id, 'BUL-13')
  assert.equal(s.bulletins[0].draft, undefined)
  const active = (await state(AS.admin)).users.filter((u) => u.status === 'Active').length
  assert.equal(count("notifications WHERE text = 'New scam bulletin: Fake toll payment texts'"), active)
  assert.equal(count("audit_log WHERE event_type = 'Bulletin Published' AND target = 'BUL-13'"), 1)
})

test('UC25 8A1 draft: only officers see it; publishing it keeps the id', async () => {
  const { post, state } = await setup()
  const d = await post<{ id: string }>('/api/bulletins/draft', AS.officer, { ...input, lookFor: '' })
  assert.equal(d.status, 200)
  assert.ok((await state(AS.officer)).bulletins.find((b) => b.id === d.json.id)?.draft)
  assert.ok(!(await state(AS.general)).bulletins.some((b) => b.id === d.json.id))
  const p = await post<{ id: string }>('/api/bulletins/publish', AS.officer, { ...input, id: d.json.id, notify: false })
  assert.equal(p.json.id, d.json.id)
  const b = (await state(AS.general)).bulletins.find((x) => x.id === d.json.id)
  assert.equal(b?.draft, undefined)
  // Published bulletins are no longer drafts, so they cannot be "re-published" as one.
  const again = await post('/api/bulletins/draft', AS.officer, { ...input, id: d.json.id })
  assert.equal(again.json.error?.message, BULLETIN_MESSAGES.draftUnavailable)
})

test('UC25 validation, role check, and notify:false', async () => {
  const { post, count } = await setup()
  assert.equal((await post('/api/bulletins/publish', AS.officer, { ...input, whatToDo: 'short' })).json.error?.field, 'whatToDo')
  assert.equal((await post('/api/bulletins/publish', AS.officer, { ...input, expiresAt: daysAhead(45) })).json.error?.field, 'expires')
  assert.equal((await post('/api/bulletins/publish', AS.officer, { ...input, expiresAt: daysAhead(-1) })).json.error?.field, 'expires')
  assert.equal((await post('/api/bulletins/draft', AS.officer, { ...input, headline: 'abc' })).json.error?.field, 'headline')
  assert.equal((await post('/api/bulletins/publish', AS.general, input)).status, 403)
  await post('/api/bulletins/publish', AS.officer, { ...input, notify: false })
  assert.equal(count("notifications WHERE text LIKE 'New scam bulletin:%'"), 0)
})

test('UC25 from a UC27 case adds a timeline entry', async () => {
  const { post, state } = await setup()
  const r = await post<{ id: string }>('/api/bulletins/publish', AS.officer, { ...input, caseId: 'CASE-0417' })
  const kase = (await state(AS.officer)).investigations.find((c) => c.id === 'CASE-0417')
  assert.ok(kase?.timeline.some((t) => t.id === `t-${r.json.id}` && t.text === `Bulletin ${r.json.id} published.`))
})

test('UC25 retire', async () => {
  const { post, state, count } = await setup()
  assert.equal((await post('/api/bulletins/retire', AS.officer, { id: 'BUL-12' })).status, 200)
  assert.equal((await state(AS.general)).bulletins.find((b) => b.id === 'BUL-12')?.retired, true)
  assert.equal(count("audit_log WHERE event_type = 'Bulletin Retired'"), 1)
  assert.equal((await post('/api/bulletins/retire', AS.officer, { id: 'BUL-404' })).status, 404)
})
