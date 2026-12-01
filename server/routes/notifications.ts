// In-app notifications: mark one or all of your own as read.

import { Hono } from 'hono'
import type { MarkReadArgs } from '../../src/api/contracts/notifications'
import { requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { body } from '../lib/http'

export function notificationRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  r.post('/read', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<MarkReadArgs>(c)
    tx(db, () => db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND recipient = ?').run(a.id, me.username))
    return c.json({ ok: true })
  })
  r.post('/read-all', (c) => {
    const me = requireUser(c.var.viewer)
    tx(db, () => db.prepare('UPDATE notifications SET read = 1 WHERE recipient = ?').run(me.username))
    return c.json({ ok: true })
  })
  return r
}
