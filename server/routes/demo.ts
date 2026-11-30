// Demo Controls > Reset demo data: rebuild the database from the seed (CLAUDE.md Section 3.1).

import { Hono } from 'hono'
import type { AppEnv } from '../auth'
import type { DB } from '../db'
import { seedDatabase } from '../seed'

export function demoRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  // ASSUMPTION: any caller may reset; it is a presenter tool, like the floating panel itself.
  r.post('/reset', (c) => {
    seedDatabase(db)
    return c.json({ ok: true })
  })
  return r
}
