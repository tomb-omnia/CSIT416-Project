// DB-backed User Inbox + live phishing test tracking + UC18 purge integration tests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AS, setup } from './helpers'

test('UC21 send now delivers phishing test emails to active recipients inbox and tracks open/click/report', async () => {
  const { post, state, count } = await setup()
  const created = await post<{ id: string; status: string; recipients: number }>('/api/tests', AS.officer, {
    name: 'Live Finance Lure',
    templateId: 'T4',
    subject: 'Action required: verify direct deposit',
    groupIds: ['G-FIN'],
    mode: 'now',
  })
  assert.equal(created.status, 200)
  assert.equal(created.json.id, 'PT-304')

  const jamieInbox = (await state('jmorales')).inbox
  const jamieMsg = jamieInbox.find((m) => m.phishingTestId === 'PT-304')
  assert.ok(jamieMsg)
  assert.equal(jamieMsg.read, false)

  const blairInbox = (await state('bfinch')).inbox
  const blairMsg = blairInbox.find((m) => m.phishingTestId === 'PT-304')
  assert.ok(blairMsg)

  // Locked user eokoro (even though in G-FIN) does not receive it.
  assert.equal(count("inbox_messages WHERE phishing_test_id = 'PT-304' AND recipient = 'eokoro'"), 0)

  // Reading marks opened: true; clicking marks clicked: true.
  assert.equal((await post('/api/inbox/read', 'jmorales', { id: jamieMsg.id })).status, 200)
  const click = await post<{ testId?: string }>('/api/inbox/click', 'jmorales', { id: jamieMsg.id })
  assert.equal(click.status, 200)
  assert.equal(click.json.testId, 'PT-304')

  // Blair reports the phishing test instead of clicking.
  const rep = await post<{ simulated: boolean }>('/api/inbox/report', 'bfinch', { id: blairMsg.id })
  assert.equal(rep.status, 200)
  assert.equal(rep.json.simulated, true)

  const results = (await state(AS.officer)).tests.find((t) => t.id === 'PT-304')!.results
  assert.deepEqual(results.find((r) => r.username === 'jmorales'), {
    username: 'jmorales',
    received: true,
    opened: true,
    clicked: true,
    reported: false,
  })
  assert.deepEqual(results.find((r) => r.username === 'bfinch'), {
    username: 'bfinch',
    received: true,
    opened: true,
    clicked: false,
    reported: true,
  })
})

test('reporting a suspicious inbox email creates a UC15 report, and UC18 purge removes it from inbox', async () => {
  const { post, state } = await setup()
  const before = (await state(AS.general)).inbox.find((m) => m.id === 'INB-0005')
  assert.ok(before)

  // jmorales reports INB-0005 (linked to mailbox M1).
  const rep = await post<{ simulated: boolean; reportId?: string }>('/api/inbox/report', AS.general, { id: 'INB-0005' })
  assert.equal(rep.status, 200)
  assert.equal(rep.json.simulated, false)
  assert.match(rep.json.reportId ?? '', /^\d{8}$/)
  assert.ok((await state(AS.officer)).reports.some((r) => r.id === rep.json.reportId))

  // CSO purges mailbox M1 -> INB-0005 vanishes from jmorales's inbox.
  const purge = await post('/api/purge', AS.officer, {
    ids: ['M1'],
    reason: 'Confirmed credential harvesting email across staff mailboxes.',
    criteria: 'sender: no-reply@rnicrosoft-support.net',
  })
  assert.equal(purge.status, 200)
  assert.equal((await state(AS.general)).inbox.some((m) => m.id === 'INB-0005'), false)
})
