// UC1 Register Account and UC2 Reset Password.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REQ } from '../../src/lib/validators'
import { setup } from './helpers'

test('UC1 register: creates an Active General User, adds to G-ALL, writes audit and activity', async () => {
  const { post, state, count } = await setup()
  const r = await post('/api/auth/register', null, { username: 'new_user-1', email: 'New.User@Montclair.edu', passwordLength: 12 })
  assert.equal(r.status, 200)
  const s = await state('cbrennan')
  const u = s.users.find((x) => x.username === 'new_user-1')
  assert.equal(u?.role, 'general')
  assert.equal(u?.status, 'Active')
  assert.equal(u?.email, 'new.user@montclair.edu')
  assert.ok(s.groups.find((g) => g.id === 'G-ALL')?.members.includes('new_user-1'))
  assert.equal(count("audit_log WHERE event_type = 'Account Created' AND target = 'new_user-1' AND actor = 'system'"), 1)
  assert.equal(count("activity_log WHERE type = 'Account Created' AND username = 'new_user-1'"), 1)
  // The new account can log in by name.
  assert.equal((await post<{ username: string }>('/api/auth/login', null, { username: 'NEW_USER-1' })).json.username, 'new_user-1')
})

test('UC1 username ALREADY IN USE (case-insensitive)', async () => {
  const { post } = await setup()
  const r = await post('/api/auth/register', null, { username: 'JMorales', email: 'someone@montclair.edu', passwordLength: 12 })
  assert.equal(r.status, 409)
  assert.equal(r.json.error?.code, 'DUPLICATE')
  assert.equal(r.json.error?.field, 'username')
  assert.equal(r.json.error?.message, `${REQ.username} ALREADY IN USE`)
})

test('UC1 email already in use and unapproved domain', async () => {
  const { post } = await setup()
  const used = await post('/api/auth/register', null, { username: 'fresh1', email: 'JMORALES@montclair.edu', passwordLength: 12 })
  assert.equal(used.json.error?.code, 'DUPLICATE')
  assert.equal(used.json.error?.message, `${REQ.regEmail} This email is already in use`)
  const bad = await post('/api/auth/register', null, { username: 'fresh2', email: 'fresh2@gmail.com', passwordLength: 12 })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error?.field, 'email')
  assert.equal(bad.json.error?.message, `${REQ.regEmail} This email is not approved. Use your organizational email address.`)
})

test('UC1 password length is re-checked (10 to 50, or the UC4 minimum if higher)', async () => {
  const { post, db } = await setup()
  const short = await post('/api/auth/register', null, { username: 'fresh3', email: 'fresh3@montclair.edu', passwordLength: 9 })
  assert.equal(short.json.error?.field, 'password')
  db.prepare('UPDATE policies SET min_password_length = 14').run()
  const belowPolicy = await post('/api/auth/register', null, { username: 'fresh3', email: 'fresh3@montclair.edu', passwordLength: 12 })
  assert.equal(belowPolicy.json.error?.field, 'password')
  assert.equal((await post('/api/auth/register', null, { username: 'fresh3', email: 'fresh3@montclair.edu', passwordLength: 14 })).status, 200)
})

test('UC2 reset: always succeeds, audits only when an account matches (3A2)', async () => {
  const { post, count } = await setup()
  const mine = () => count("audit_log WHERE event_type = 'Password Reset' AND target = 'jmorales' AND actor = 'jmorales'")
  const seeded = mine() // the seed has random historical entries of the same shape
  assert.equal((await post('/api/auth/reset', null, { email: 'jmorales@montclair.edu', passwordLength: 12 })).status, 200)
  assert.equal(mine(), seeded + 1)
  const before = count("audit_log WHERE event_type = 'Password Reset'")
  assert.equal((await post('/api/auth/reset', null, { email: 'nobody@montclair.edu', passwordLength: 12 })).status, 200)
  assert.equal(count("audit_log WHERE event_type = 'Password Reset'"), before)
  assert.equal((await post('/api/auth/reset', null, { email: 'jmorales@montclair.edu', passwordLength: 3 })).json.error?.field, 'password')
})
