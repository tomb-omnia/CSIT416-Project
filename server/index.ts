// The Hono app. Exported as a factory so tests can call app.request() against an in-memory DB.

import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { viewerMiddleware, type AppEnv } from './auth'
import { getVersion, type DB } from './db'
import { errorResponse } from './lib/errors'
import { subscribeStateChanges } from './lib/events'
import { mountRoutes } from './routes'
import { buildSnapshot } from './snapshot'

export function createApp(db: DB) {
  const app = new Hono<AppEnv>()
  app.onError((e, c) => errorResponse(c, e))

  // Health check used by the app to decide between backend and mock mode.
  app.get('/api/health', (c) => c.json({ ok: true, service: 'phishguard' }))

  // Real-time version broadcast stream for multi-window sync (emits only { version }).
  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      let cleaned = false
      let resolveDone: (() => void) | undefined

      const unsub = subscribeStateChanges((version) => {
        stream.writeSSE({ event: 'sync', data: JSON.stringify({ version }) }).catch(() => undefined)
      })
      const hb = setInterval(() => {
        stream.writeSSE({ event: 'ping', data: '' }).catch(() => undefined)
      }, 25_000)
      hb.unref?.()

      const cleanup = () => {
        if (cleaned) return
        cleaned = true
        clearInterval(hb)
        unsub()
        resolveDone?.()
      }

      stream.onAbort(cleanup)
      c.req.raw.signal?.addEventListener('abort', cleanup, { once: true })

      await stream.writeSSE({ event: 'connected', data: JSON.stringify({ version: getVersion(db) }) })
      if (cleaned) return

      await new Promise<void>((resolve) => {
        resolveDone = resolve
        if (cleaned) resolve()
      })
    }),
  )

  app.use('/api/*', viewerMiddleware(db))

  // Everything the caller may see, filtered by role. No header = public (login/register pages).
  app.get('/api/state', (c) => c.json(buildSnapshot(db, c.var.viewer)))

  mountRoutes(app, db)
  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Unknown API route.' } }, 404))
  return app
}
