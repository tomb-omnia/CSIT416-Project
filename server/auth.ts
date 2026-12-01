// Mock authentication (CLAUDE.md Section 3.1): there are no passwords, sessions, or tokens.
// ASSUMPTION: the server trusts the X-Demo-User header the app sends. This is only safe because
// the server listens on 127.0.0.1 (see main.ts) and holds fictional demo data.

import type { MiddlewareHandler } from 'hono'
import type { Role, User } from '../src/store/types'
import type { DB } from './db'
import { ApiError, forbidden } from './lib/errors'
import { loadItems } from './tables/define'
import { usersTable } from './tables'

export type AppEnv = { Variables: { viewer: User | null } }

export const DEMO_USER_HEADER = 'X-Demo-User'

export function loadUser(db: DB, username: string): User | null {
  return loadItems(db, usersTable, 'username = ?', username)[0] ?? null
}

/** Sets c.var.viewer from the header. Unknown usernames are rejected so a stale session is noticed. */
export function viewerMiddleware(db: DB): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const name = c.req.header(DEMO_USER_HEADER)
    if (!name) {
      c.set('viewer', null)
      return next()
    }
    const user = loadUser(db, name)
    if (!user) throw new ApiError(401, 'UNAUTHENTICATED', 'Your session has ended. Please log in again.')
    c.set('viewer', user)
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
