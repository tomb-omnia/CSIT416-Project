// POST /api/auth/login (mock, no UC), /api/auth/register (UC1), /api/auth/reset (UC2).
// No passwords are stored or sent; only their length is re-checked (CLAUDE.md Section 3.1).

import { Hono } from 'hono'
import type { LoginArgs, LoginResult, RegisterArgs, ResetPasswordArgs } from '../../src/api/contracts/auth'
import * as V from '../../src/lib/validators'
import { DEMO_ACCOUNTS } from '../../src/store/seed'
import type { User } from '../../src/store/types'
import { nowIso } from '../../src/lib/dates'
import type { AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, duplicate } from '../lib/errors'
import { logActivity, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { groupsTable, loadPolicies, usersTable } from '../tables'

export function authRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/login', async (c) => {
    const a = await body<LoginArgs>(c)
    const users = loadItems(db, usersTable)
    const typed = (a.username ?? '').trim().toLowerCase()
    let user: User | undefined
    if (a.demo) user = users.find((u) => u.username === a.username)
    else {
      // ASSUMPTION: a username registered as an Active General User (e.g. via UC1) logs in as that
      // account; anything else logs in as the demo General User (CLAUDE.md Section 6).
      user = users.find((u) => u.username.toLowerCase() === typed && u.role === 'general' && u.status === 'Active')
      user ??= users.find((u) => u.username === DEMO_ACCOUNTS.general)
    }
    if (!user) throw badRequest('Unknown demo account.')
    const u = user
    tx(db, () => {
      db.prepare('UPDATE users SET last_login = ? WHERE username = ?').run(nowIso(), u.username)
      logActivity(db, u.username, 'Login')
    })
    return c.json<LoginResult>({ username: u.username })
  })

  r.post('/register', async (c) => {
    const a = await body<RegisterArgs>(c)
    const username = (a.username ?? '').trim()
    const email = (a.email ?? '').trim().toLowerCase()
    tx(db, () => {
      const users = loadItems(db, usersTable)
      const policies = loadPolicies(db)
      const uErr = V.username(username, users.map((u) => u.username))
      if (uErr) throw uErr.endsWith('ALREADY IN USE') ? duplicate(uErr, 'username') : badRequest(uErr, 'username')
      const eErr = V.registrationEmail(email, users.map((u) => u.email), policies.approvedDomains)
      if (eErr) throw eErr.includes('already in use') ? duplicate(eErr, 'email') : badRequest(eErr, 'email')
      check(V.password('x'.repeat(Math.max(0, Number(a.passwordLength) || 0)), Math.max(10, policies.minPasswordLength)), 'password')
      insertItem(db, usersTable, { username, name: username, email, role: 'general', status: 'Active', lastLogin: null, group: 'Unassigned', accessReview: 'Not Reviewed' })
      const all = loadItems(db, groupsTable, 'id = ?', 'G-ALL')[0]
      if (all) db.prepare('UPDATE user_groups SET members = ? WHERE id = ?').run(JSON.stringify([...all.members, username]), all.id)
      writeAudit(db, null, 'Account Created', username, { newValue: 'General User' })
      logActivity(db, username, 'Account Created')
    })
    return c.json({ ok: true })
  })

  r.post('/reset', async (c) => {
    const a = await body<ResetPasswordArgs>(c)
    const policies = loadPolicies(db)
    check(V.password('x'.repeat(Math.max(0, Number(a.passwordLength) || 0)), Math.max(10, policies.minPasswordLength)), 'password')
    // UC2 3A2: always succeed; only record the reset when an account matches.
    const user = loadItems(db, usersTable, 'email = ?', (a.email ?? '').trim())[0]
    if (user) tx(db, () => writeAudit(db, user, 'Password Reset', user.username))
    return c.json({ ok: true })
  })

  return r
}
