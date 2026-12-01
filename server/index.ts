// The Hono app. Exported as a factory so tests can call app.request() against an in-memory DB.

import { Hono } from 'hono'
import { viewerMiddleware, type AppEnv } from './auth'
import type { DB } from './db'
import { errorResponse } from './lib/errors'
import { mountRoutes } from './routes'
import { buildSnapshot } from './snapshot'

export function createApp(db: DB) {
  const app = new Hono<AppEnv>()
  app.onError((e, c) => errorResponse(c, e))

  // Health check used by the app to decide between backend and mock mode.
  app.get('/api/health', (c) => c.json({ ok: true, service: 'phishguard' }))

  app.use('/api/*', viewerMiddleware(db))

  // Everything the caller may see, filtered by role. No header = public (login/register pages).
  app.get('/api/state', (c) => c.json(buildSnapshot(db, c.var.viewer)))

  mountRoutes(app, db)
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Unknown API route.' } }, 404))
  return app
}
