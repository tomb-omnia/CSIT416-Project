// UC32 Personal Security Checkup.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ALL, CHECKUP_INCOMPLETE } from '../../src/lib/checkup'
import { AS, setup } from './helpers'

test('UC32 submit: server scores the answers and saves recommendations', async () => {
  const { post, state } = await setup()
  const best = Object.fromEntries(ALL.map((q) => [q.id, 0])) // first choice is worth 3 points everywhere
  const r = await post<{ id: string; score: number; recommendations: string[] }>('/api/checkup/submit', AS.general, { answers: best, score: 1 })
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'CHK-2')
  assert.equal(r.json.score, 100)
  assert.deepEqual(r.json.recommendations, [])
  const weak = { ...best, mfa: 3, updates: 3 }
  const w = await post<{ score: number; recommendations: string[] }>('/api/checkup/submit', AS.general, { answers: weak })
  assert.equal(w.json.score, Math.round(((ALL.length * 3 - 6) / (ALL.length * 3)) * 100))
  assert.equal(w.json.recommendations.length, 2)
  const mine = (await state(AS.general)).checkups
  assert.equal(mine[0]?.score, w.json.score)
})

test('UC32 alternates: incomplete answers, out-of-range answer, wrong role', async () => {
  const { post } = await setup()
  assert.equal((await post('/api/checkup/submit', AS.general, { answers: { unique: 0 } })).json.error?.message, CHECKUP_INCOMPLETE)
  const out = Object.fromEntries(ALL.map((q) => [q.id, 0]))
  out.unique = 9
  assert.equal((await post('/api/checkup/submit', AS.general, { answers: out })).status, 400)
  assert.equal((await post('/api/checkup/submit', AS.officer, { answers: {} })).status, 403)
})
