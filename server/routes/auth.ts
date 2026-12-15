// Auth routes: POST /api/auth/login, /switch-role, /logout, /verify-password,
// /register (UC1), /request-reset & /reset (UC2).
// Passwords are scrypt-hashed in user_credentials and sessions live in SQLite.

import { Hono } from 'hono'
import type {
  LoginArgs,
  LoginResult,
  RegisterArgs,
  RequestResetArgs,
  RequestResetResult,
  ResetPasswordArgs,
  SwitchRoleArgs,
  VerifyPasswordArgs,
} from '../../src/api/contracts/auth'
import * as V from '../../src/lib/validators'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../../src/store/seed'
import type { User } from '../../src/store/types'
import { nowIso } from '../../src/lib/dates'
import { createSession, requireUser, revokeSession, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { hashPassword, randomToken, verifyPassword } from '../lib/crypto'
import { badRequest, duplicate, forbidden, unauthorized } from '../lib/errors'
import { logActivity, nextId, notify, usernamesWithRole, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { groupsTable, inboxTable, loadPolicies, usersTable } from '../tables'

interface CredRow {
  username: string
  password_hash: string
  salt: string
  failed_attempts: number
}

export function authRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/login', async (c) => {
    const a = await body<LoginArgs>(c)
    const users = loadItems(db, usersTable)
    const typed = (a.username ?? '').trim().toLowerCase()

    // Demo quick sign-in buttons: bypass password prompt but still issue a real server session.
    if (a.demo) {
      const user = users.find((u) => u.username === a.username)
      if (!user) throw badRequest('Unknown demo account.')
      if (user.status !== 'Active') throw forbidden(`This account is ${user.status.toLowerCase()}.`)
      const sess = tx(db, () => {
        db.prepare('UPDATE users SET last_login = ? WHERE username = ?').run(nowIso(), user.username)
        logActivity(db, user.username, 'Login')
        return createSession(db, user.username)
      })
      return c.json<LoginResult>({ username: user.username, token: sess.token, expiresAt: sess.expiresAt })
    }

    // Standard username + password login: enforce scrypt password + UC4 failed_attempts lockout.
    if (typeof a.password === 'string') {
      const user = users.find((u) => u.username.toLowerCase() === typed || u.email.toLowerCase() === typed)
      if (!user) throw unauthorized('Invalid username or password.')

      if (user.status === 'Locked') {
        tx(db, () => logActivity(db, user.username, 'Failed Login', 'Failure'))
        throw forbidden('This account is locked due to repeated failed login attempts. Contact a Site Administrator.')
      }
      if (user.status === 'Deactivated') {
        tx(db, () => logActivity(db, user.username, 'Failed Login', 'Failure'))
        throw forbidden('This account has been deactivated. Contact a Site Administrator.')
      }

      const cred = db.prepare('SELECT username, password_hash, salt, failed_attempts FROM user_credentials WHERE username = ?').get(user.username) as
        | CredRow
        | undefined
      const ok = cred ? verifyPassword(a.password, cred.password_hash, cred.salt) : false

      if (!ok) {
        // Commit the failed attempt / lockout first, then throw after tx() finishes.
        const failure = tx(db, () => {
          const policies = loadPolicies(db)
          const nextAttempts = (cred?.failed_attempts ?? 0) + 1
          const now = nowIso()
          logActivity(db, user.username, 'Failed Login', 'Failure')
          if (nextAttempts >= policies.failedAttempts) {
            db.prepare("UPDATE users SET status = 'Locked' WHERE username = ?").run(user.username)
            db.prepare('UPDATE user_credentials SET failed_attempts = ?, locked_at = ?, updated_at = ? WHERE username = ?').run(
              nextAttempts,
              now,
              now,
              user.username,
            )
            writeAudit(db, null, 'Account Locked', user.username, { oldValue: 'Active', newValue: 'Locked' })
            notify(
              db,
              usernamesWithRole(db, 'admin', true),
              `Account ${user.username} was locked after ${nextAttempts} failed login attempts.`,
              '/admin/users',
            )
            return { locked: true, attempts: nextAttempts, remaining: 0 }
          }
          db.prepare('UPDATE user_credentials SET failed_attempts = ?, updated_at = ? WHERE username = ?').run(nextAttempts, now, user.username)
          return { locked: false, attempts: nextAttempts, remaining: policies.failedAttempts - nextAttempts }
        })
        if (failure.locked) throw forbidden(`Account locked after ${failure.attempts} failed login attempts. Contact a Site Administrator.`)
        throw unauthorized(`Invalid username or password. ${failure.remaining} attempt(s) remaining before lockout.`)
      }

      const sess = tx(db, () => {
        const now = nowIso()
        db.prepare('UPDATE user_credentials SET failed_attempts = 0, locked_at = NULL, updated_at = ? WHERE username = ?').run(now, user.username)
        db.prepare('UPDATE users SET last_login = ? WHERE username = ?').run(now, user.username)
        logActivity(db, user.username, 'Login', 'Success')
        return createSession(db, user.username)
      })
      return c.json<LoginResult>({ username: user.username, token: sess.token, expiresAt: sess.expiresAt })
    }

    // Legacy passwordless login helper (used by existing API tests).
    let user: User | undefined = users.find((u) => u.username.toLowerCase() === typed && u.role === 'general' && u.status === 'Active')
    user ??= users.find((u) => u.username === DEMO_ACCOUNTS.general)
    if (!user) throw badRequest('Unknown demo account.')
    const u = user
    const sess = tx(db, () => {
      db.prepare('UPDATE users SET last_login = ? WHERE username = ?').run(nowIso(), u.username)
      logActivity(db, u.username, 'Login')
      return createSession(db, u.username)
    })
    return c.json<LoginResult>({ username: u.username, token: sess.token, expiresAt: sess.expiresAt })
  })

  r.post('/switch-role', async (c) => {
    const a = await body<SwitchRoleArgs>(c)
    const targetName = DEMO_ACCOUNTS[a.role]
    if (!targetName) throw badRequest('Unknown role.', 'role')
    const user = loadItems(db, usersTable, 'username = ?', targetName)[0]
    if (!user || user.status !== 'Active') throw forbidden('Demo account is not active.')
    const sess = tx(db, () => {
      if (c.var.sessionToken) revokeSession(db, c.var.sessionToken)
      return createSession(db, user.username)
    })
    return c.json<LoginResult>({ username: user.username, token: sess.token, expiresAt: sess.expiresAt })
  })

  r.post('/logout', (c) => {
    const token = c.var.sessionToken
    const viewer = c.var.viewer
    if (token) {
      tx(db, () => {
        revokeSession(db, token)
        if (viewer) logActivity(db, viewer.username, 'Logout')
      })
    }
    return c.json({ ok: true })
  })

  r.post('/verify-password', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<VerifyPasswordArgs>(c)
    if (!a.password) throw badRequest('Password is required.', 'password')
    const cred = db.prepare('SELECT password_hash, salt FROM user_credentials WHERE username = ?').get(me.username) as
      | { password_hash: string; salt: string }
      | undefined
    if (!cred || !verifyPassword(a.password, cred.password_hash, cred.salt)) {
      throw badRequest('Incorrect password. Please try again.', 'password')
    }
    return c.json({ ok: true })
  })

  r.post('/register', async (c) => {
    const a = await body<RegisterArgs>(c)
    const username = (a.username ?? '').trim()
    const email = (a.email ?? '').trim().toLowerCase()
    tx(db, () => {
      const users = loadItems(db, usersTable)
      const policies = loadPolicies(db)
      const minPw = Math.max(10, policies.minPasswordLength)
      const uErr = V.username(username, users.map((u) => u.username))
      if (uErr) throw uErr.endsWith('ALREADY IN USE') ? duplicate(uErr, 'username') : badRequest(uErr, 'username')
      const eErr = V.registrationEmail(email, users.map((u) => u.email), policies.approvedDomains)
      if (eErr) throw eErr.includes('already in use') ? duplicate(eErr, 'email') : badRequest(eErr, 'email')
      const pwToCheck = typeof a.password === 'string' ? a.password : 'x'.repeat(Math.max(0, Number(a.passwordLength) || 0))
      check(V.password(pwToCheck, minPw), 'password')

      const { hash, salt } = hashPassword(typeof a.password === 'string' ? a.password : DEMO_PASSWORD)
      const now = nowIso()
      insertItem(db, usersTable, { username, name: username, email, role: 'general', status: 'Active', lastLogin: null, group: 'Unassigned', accessReview: 'Not Reviewed' })
      db.prepare('INSERT INTO user_credentials (username, password_hash, salt, failed_attempts, locked_at, updated_at) VALUES (?, ?, ?, 0, NULL, ?)').run(
        username,
        hash,
        salt,
        now,
      )
      const all = loadItems(db, groupsTable, 'id = ?', 'G-ALL')[0]
      if (all) db.prepare('UPDATE user_groups SET members = ? WHERE id = ?').run(JSON.stringify([...all.members, username]), all.id)
      writeAudit(db, null, 'Account Created', username, { newValue: 'General User' })
      logActivity(db, username, 'Account Created')
    })
    return c.json({ ok: true })
  })

  r.post('/request-reset', async (c) => {
    const a = await body<RequestResetArgs>(c)
    check(V.recoverEmail(a.email ?? ''), 'email')
    const email = a.email.trim().toLowerCase()
    const user = loadItems(db, usersTable, 'email = ?', email)[0]
    if (!user) return c.json<RequestResetResult>({ ok: true })

    const token = tx(db, () => {
      const t = randomToken()
      const now = Date.now()
      const createdAt = new Date(now).toISOString()
      const expiresAt = new Date(now + 30 * 60_000).toISOString()
      db.prepare('INSERT INTO reset_tokens (token, username, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
        t,
        user.username,
        user.email,
        createdAt,
        expiresAt,
      )
      insertItem(db, inboxTable, {
        id: nextId(db, 'inbox_messages', 'id', 'INB'),
        recipient: user.username,
        sender: 'no-reply@phishguard.montclair.edu',
        fromName: 'PhishGuard Security',
        subject: 'PhishGuard Account Recovery',
        body: 'Select the recovery link below to choose a new password. This link expires in 30 minutes.',
        receivedAt: createdAt,
        read: false,
        kind: 'system',
        resetToken: t,
        purged: false,
      })
      return t
    })
    return c.json<RequestResetResult>({ ok: true, demoToken: token })
  })

  r.post('/reset', async (c) => {
    const a = await body<ResetPasswordArgs>(c)
    const policies = loadPolicies(db)
    const minPw = Math.max(10, policies.minPasswordLength)
    const pwToCheck = typeof a.password === 'string' ? a.password : 'x'.repeat(Math.max(0, Number(a.passwordLength) || 0))
    check(V.password(pwToCheck, minPw), 'password')

    tx(db, () => {
      let targetUser: User | undefined
      if (a.token) {
        const tok = db.prepare('SELECT token, username, expires_at, used_at FROM reset_tokens WHERE token = ?').get(a.token) as
          | { token: string; username: string; expires_at: string; used_at: string | null }
          | undefined
        if (!tok || tok.used_at || new Date(tok.expires_at).getTime() <= Date.now()) {
          throw badRequest('This recovery link is invalid or has expired. Request a new one.')
        }
        targetUser = loadItems(db, usersTable, 'username = ?', tok.username)[0]
        db.prepare('UPDATE reset_tokens SET used_at = ? WHERE token = ?').run(nowIso(), tok.token)
      } else {
        targetUser = loadItems(db, usersTable, 'email = ?', (a.email ?? '').trim())[0]
      }
      // UC2 3A2: always succeed; only record the reset when an account matches.
      if (!targetUser) return
      if (typeof a.password === 'string') {
        const { hash, salt } = hashPassword(a.password)
        const now = nowIso()
        db.prepare('UPDATE user_credentials SET password_hash = ?, salt = ?, failed_attempts = 0, locked_at = NULL, updated_at = ? WHERE username = ?').run(
          hash,
          salt,
          now,
          targetUser.username,
        )
      }
      writeAudit(db, targetUser, 'Password Reset', targetUser.username)
    })
    return c.json({ ok: true })
  })

  return r
}
