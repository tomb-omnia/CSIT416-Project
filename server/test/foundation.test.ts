// Foundation guarantees every unit relies on:
// 1. seed -> database -> snapshot reproduces createSeed() exactly (columns, booleans, null vs
//    undefined, JSON, ordering);
// 2. each role's snapshot contains what its screens read and nothing it must not see.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DemoState } from '../../src/store/types'
import { loadState } from '../snapshot'
import { TABLES } from '../tables'
import { AS, setup } from './helpers'

test('every array collection in DemoState has a table', async () => {
  const { seed } = await setup()
  const arrays = Object.entries(seed).filter(([, v]) => Array.isArray(v)).map(([k]) => k).sort()
  assert.deepEqual(TABLES.map((t) => t.collection).sort(), arrays)
})

test('snapshot round-trip reproduces the seed', async () => {
  const { db, seed } = await setup()
  const loaded = loadState(db)
  for (const key of Object.keys(seed) as (keyof DemoState)[]) assert.deepStrictEqual(loaded[key], seed[key], `collection ${key}`)
})

test('reset keeps the snapshot version increasing', async () => {
  const { call, post } = await setup()
  const v1 = (await call<{ version: number }>('GET', '/api/state', null)).json.version
  await post('/api/demo/reset', null)
  const v2 = (await call<{ version: number }>('GET', '/api/state', null)).json.version
  assert.ok(v2 > v1)
})

type Key = keyof DemoState
const nonEmpty = (s: DemoState, keys: Key[]) => keys.forEach((k) => assert.ok((s[k] as unknown[]).length > 0, `${k} should not be empty`))
const empty = (s: DemoState, keys: Key[]) => keys.forEach((k) => assert.equal((s[k] as unknown[]).length, 0, `${k} should be empty`))

test('public snapshot: only what the register and awareness pages need', async () => {
  const { state } = await setup()
  const s = await state(null)
  nonEmpty(s, ['users', 'templates', 'tests'])
  assert.ok(s.policies.approvedDomains.length > 0)
  assert.ok(s.users.every((u) => u.name === ''), 'public users carry only username and email')
  assert.ok(s.tests.every((t) => t.results.length === 0), 'no per-user test results')
  empty(s, ['audit', 'activity', 'notifications', 'reports', 'articles', 'assignments', 'investigations', 'mailbox', 'inbox', 'groups'])
})

test('general user: own records and the shared reference data', async () => {
  const { state } = await setup()
  const s = await state(AS.general)
  nonEmpty(s, ['users', 'modules', 'questions', 'simEmails', 'blocklist', 'assignments', 'certificates', 'reports', 'scans', 'verifications', 'checkups', 'notifications', 'articles', 'bulletins', 'advisories', 'inbox'])
  empty(s, ['audit', 'activity', 'mailbox', 'investigations', 'groups', 'complianceReports'])
  for (const k of ['reports', 'scans', 'verifications', 'checkups', 'assignments', 'certificates'] as const)
    assert.ok((s[k] as { username?: string; reporter?: string }[]).every((r) => (r.username ?? r.reporter) === AS.general), `${k} only own`)
  assert.ok(s.inbox.every((m) => m.recipient === AS.general && !m.purged), 'inbox only own non-purged')
  assert.ok(s.notifications.every((n) => n.to === AS.general))
  assert.ok(s.articles.every((a) => a.status === 'Published' || a.author === AS.general))
  assert.ok(s.users.filter((u) => u.username !== AS.general).every((u) => u.email === ''), 'other users emails hidden')
  assert.ok(s.users.find((u) => u.username === AS.general)?.email, 'own email visible')
  assert.ok(s.tests.every((t) => t.results.length === 0))
})

test('training coordinator: training data, groups, test results', async () => {
  const { state } = await setup()
  const s = await state(AS.trainer)
  nonEmpty(s, ['modules', 'assignments', 'questions', 'certificates', 'groups', 'tests', 'templates', 'users'])
  assert.ok(s.tests.some((t) => t.results.length > 0))
  assert.ok(new Set(s.assignments.map((a) => a.username)).size > 1, 'all users assignments')
  empty(s, ['audit', 'activity', 'mailbox', 'investigations'])
})

test('cybersecurity officer: all reports, investigations, mailbox, pending articles', async () => {
  const { state } = await setup()
  const s = await state(AS.officer)
  nonEmpty(s, ['reports', 'investigations', 'mailbox', 'templates', 'groups', 'tests', 'blocklist'])
  assert.ok(new Set(s.reports.map((r) => r.reporter)).size > 1)
  assert.ok(s.articles.some((a) => a.status === 'Pending Review'))
  assert.ok(s.reports.some((r) => r.kind === 'email' && r.conflict), 'seeded UC19 conflict visible')
  empty(s, ['audit', 'activity'])
})

test('site administrator: everything, including audit and activity', async () => {
  const { state } = await setup()
  const s = await state(AS.admin)
  nonEmpty(s, ['audit', 'activity', 'users'])
  assert.ok(s.users.some((u) => u.reviewLockedBy), 'access review data present')
  assert.ok(s.notifications.every((n) => n.to === AS.admin), 'notifications stay personal')
})

test('unknown user header is rejected', async () => {
  const { call } = await setup()
  const r = await call('GET', '/api/state', 'nobody-here')
  assert.equal(r.status, 401)
})
