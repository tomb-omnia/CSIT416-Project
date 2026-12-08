// UC1 Register Account and UC2 Reset Password.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REQ } from '../../src/lib/validators'
import { DEMO_PASSWORD } from '../../src/store/seed'
import { AS, setup } from './helpers'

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

test('real password login, Bearer sessions, UC4 failed-attempt lockout, and UC3 unlock', async () => {
  const { app, db, post, state, count } = await setup()

  // Register a fresh user with a real password and log in using it.
  const reg = await post('/api/auth/register', null, {
    username: 'locktest',
    email: 'locktest@montclair.edu',
    password: 'StrongPassword123',
    passwordLength: 17,
  })
  assert.equal(reg.status, 200)

  const okLogin = await post<{ username: string; token?: string }>('/api/auth/login', null, {
    username: 'locktest',
    password: 'StrongPassword123',
  })
  assert.equal(okLogin.status, 200)
  assert.ok(okLogin.json.token)

  // Bearer token authenticates GET /api/state as that user.
  const stateRes = await app.request('/api/state', { headers: { Authorization: `Bearer ${okLogin.json.token}` } })
  assert.equal(stateRes.status, 200)
  const snap = (await stateRes.json()) as { me: { username: string } | null }
  assert.equal(snap.me?.username, 'locktest')

  // Wrong password 4 times -> 401 with remaining attempts; 5th -> 403 locked + audit + admin notification.
  for (let i = 1; i <= 4; i++) {
    const bad = await post('/api/auth/login', null, { username: 'locktest', password: 'BadPassword!' })
    assert.equal(bad.status, 401)
    assert.match(bad.json.error?.message ?? '', new RegExp(`${5 - i} attempt`))
  }
  const locked = await post('/api/auth/login', null, { username: 'locktest', password: 'BadPassword!' })
  assert.equal(locked.status, 403)
  assert.match(locked.json.error?.message ?? '', /Account locked/)
  assert.equal((await state(AS.admin)).users.find((u) => u.username === 'locktest')?.status, 'Locked')
  assert.equal(count("audit_log WHERE event_type = 'Account Locked' AND target = 'locktest'"), 1)
  assert.equal(count("activity_log WHERE type = 'Failed Login' AND username = 'locktest'"), 5)

  // Existing session token is immediately invalid once user is locked.
  const afterLock = await app.request('/api/state', { headers: { Authorization: `Bearer ${okLogin.json.token}` } })
  assert.equal(afterLock.status, 401)

  // UC3 Reactivate unlocks the account and resets failed_attempts so login works again.
  assert.equal((await post('/api/admin/users/manage', AS.admin, { username: 'locktest', action: 'reactivate' })).status, 200)
  const unlockedLogin = await post<{ token?: string }>('/api/auth/login', null, {
    username: 'locktest',
    password: 'StrongPassword123',
  })
  assert.equal(unlockedLogin.status, 200)
  assert.ok(unlockedLogin.json.token)

  // Verify admin password check for UC3.
  const badVerify = await app.request('/api/auth/verify-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Demo-User': AS.admin },
    body: JSON.stringify({ password: 'wrong' }),
  })
  assert.equal(badVerify.status, 400)
  const goodVerify = await app.request('/api/auth/verify-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Demo-User': AS.admin },
    body: JSON.stringify({ password: DEMO_PASSWORD }),
  })
  assert.equal(goodVerify.status, 200)

  // Expired session is rejected and cleaned up; logout revokes session.
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(new Date(Date.now() - 10_000).toISOString(), unlockedLogin.json.token!)
  const expiredRes = await app.request('/api/state', { headers: { Authorization: `Bearer ${unlockedLogin.json.token}` } })
  assert.equal(expiredRes.status, 401)
  assert.equal(count('sessions WHERE token = ?', unlockedLogin.json.token!), 0)
})

test('UC2 request-reset delivers inbox email and single-use token updates password hash', async () => {
  const { post, state } = await setup()
  const req = await post<{ ok: true; demoToken?: string }>('/api/auth/request-reset', null, { email: 'bfinch@montclair.edu' })
  assert.equal(req.status, 200)
  assert.ok(req.json.demoToken)
  assert.ok((await state('bfinch')).inbox.some((m) => m.resetToken === req.json.demoToken))

  const reset = await post('/api/auth/reset', null, {
    email: 'bfinch@montclair.edu',
    password: 'NewSecurePassword99',
    passwordLength: 19,
    token: req.json.demoToken,
  })
  assert.equal(reset.status, 200)

  // Reusing the same token is rejected.
  const reuse = await post('/api/auth/reset', null, {
    email: 'bfinch@montclair.edu',
    password: 'AnotherPassword99',
    passwordLength: 17,
    token: req.json.demoToken,
  })
  assert.equal(reuse.status, 400)

  // New password logs in; old password fails.
  assert.equal((await post('/api/auth/login', null, { username: 'bfinch', password: DEMO_PASSWORD })).status, 401)
  assert.equal((await post('/api/auth/login', null, { username: 'bfinch', password: 'NewSecurePassword99' })).status, 200)
})
