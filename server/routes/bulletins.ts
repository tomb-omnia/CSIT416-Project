// Routes for the bulletins unit. Follow the pattern in routes/email.ts and docs/backend-conventions.md.

import { Hono } from 'hono'
import type { AppEnv } from '../auth'
import type { DB } from '../db'

export function bulletinsRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  void db
  return r
}
