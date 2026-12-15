// Real server session management + test header fallback (127.0.0.1 local backend).
// Browser tabs authenticate with `Authorization: Bearer <token>` stored per-tab in sessionStorage;
// `X-Demo-User` remains supported for the loopback API test harness.

import type { MiddlewareHandler } from 'hono'
import type { Role, User } from '../src/store/types'
import { nowIso } from '../src/lib/dates'
import type { DB } from './db'
import { randomToken } from './lib/crypto'
import { ApiError, forbidden, unauthorized } from './lib/errors'
import { loadItems } from './tables/define'
import { loadPolicies, usersTable } from './tables'

export type AppEnv = { Variables: { viewer: User | null; sessionToken: string | null } }

export const DEMO_USER_HEADER = 'X-Demo-User'

export function loadUser(db: DB, username: string): User | null {
  return loadItems(db, usersTable, 'username = ?', username)[0] ?? null
}

export function createSession(db: DB, username: string): { token: string; expiresAt: string } {
  const timeoutMs = loadPolicies(db).sessionTimeoutMinutes * 60_000
  const now = Date.now()
  const token = randomToken()
  const createdAt = new Date(now).toISOString()
  const expiresAt = new Date(now + timeoutMs).toISOString()
  db.prepare('INSERT INTO sessions (token, username, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    token,
    username,
    createdAt,
    createdAt,
    expiresAt,
  )
  return { token, expiresAt }
}

export function revokeSession(db: DB, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

export function revokeUserSessions(db: DB, username: string): void {
  db.prepare('DELETE FROM sessions WHERE username = ?').run(username)
}

/** Sets c.var.viewer from Bearer session token (or X-Demo-User in tests). */
export function viewerMiddleware(db: DB): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authHeader = c.req.header('Authorization')
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim()
      if (!token) throw unauthorized('Your session has ended. Please log in again.')
      const sess = db.prepare('SELECT token, username, expires_at FROM sessions WHERE token = ?').get(token) as
        | { token: string; username: string; expires_at: string }
        | undefined
      if (!sess) throw unauthorized('Your session has ended. Please log in again.')
      if (new Date(sess.expires_at).getTime() <= Date.now()) {
        revokeSession(db, sess.token)
        throw unauthorized('Your session has expired. Please log in again.')
      }
      const user = loadUser(db, sess.username)
      if (!user || user.status !== 'Active') {
        revokeSession(db, sess.token)
        throw unauthorized('Your session has ended. Please log in again.')
      }
      const timeoutMs = loadPolicies(db).sessionTimeoutMinutes * 60_000
      const now = Date.now()
      db.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE token = ?').run(
        nowIso(),
        new Date(now + timeoutMs).toISOString(),
        sess.token,
      )
      c.set('viewer', user)
      c.set('sessionToken', sess.token)
      return next()
    }

    const name = c.req.header(DEMO_USER_HEADER)
    if (!name) {
      c.set('viewer', null)
      c.set('sessionToken', null)
      return next()
    }
    const user = loadUser(db, name)
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has ended. Please log in again.')
    c.set('viewer', user)
    c.set('sessionToken', null)
    return next()
  }
}

/** The logged-in user, or 401. */
export function requireUser(viewer: User | null): User {
  if (!viewer) throw new ApiError(401, 'UNAUTHENTICATED', 'Please log in.')
  return viewer
}

/** The logged-in user if their role is allowed, otherwise 401/403. */
export function requireRole(viewer: User | null, ...roles: Role[]): User {
  const u = requireUser(viewer)
  if (!roles.includes(u.role)) throw forbidden()
  return u
}
