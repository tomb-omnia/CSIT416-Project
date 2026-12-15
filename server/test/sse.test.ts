// Server-Sent Events (SSE) and transaction commit broadcast tests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tx } from '../db'
import { subscribeStateChanges } from '../lib/events'
import { AS, setup } from './helpers'

test('tx() publishes version change on commit and never on rollback', async () => {
  const { db } = await setup()
  const versions: number[] = []
  const unsub = subscribeStateChanges((v) => versions.push(v))
  try {
    tx(db, () => {
      db.prepare("UPDATE users SET name = 'Test' WHERE username = 'jmorales'").run()
    })
    assert.equal(versions.length, 1)

    assert.throws(() => {
      tx(db, () => {
        db.prepare("UPDATE users SET name = 'ShouldRollback' WHERE username = 'jmorales'").run()
        throw new Error('boom')
      })
    })
    assert.equal(versions.length, 1)
  } finally {
    unsub()
  }
})

test('GET /api/events streams connected event and sync event after a write', async () => {
  const { app, post } = await setup()
  const ctl = new AbortController()
  const res = await app.request('/api/events', { signal: ctl.signal })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/)

  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  try {
    const first = await reader.read()
    const chunk1 = dec.decode(first.value)
    assert.match(chunk1, /event: connected/)

    // Trigger a write and verify a sync event arrives on the open stream.
    await post('/api/notifications/read-all', AS.general)
    const second = await reader.read()
    const chunk2 = dec.decode(second.value)
    assert.match(chunk2, /event: sync/)
  } finally {
    ctl.abort()
    await reader.cancel().catch(() => undefined)
  }
})
