// Mounts every router under /api. Each unit owns one file; this list does not change.

import type { Hono } from 'hono'
import type { AppEnv } from '../auth'
import type { DB } from '../db'
import { authRoutes } from './auth'
import { notificationRoutes } from './notifications'
import { demoRoutes } from './demo'
import { emailRoutes } from './email'
import { adminRoutes } from './admin'
import { scansRoutes } from './scans'
import { verifyRoutes } from './verify'
import { purgeRoutes } from './purge'
import { testsRoutes } from './tests'
import { incidentsRoutes } from './incidents'
import { investigationsRoutes } from './investigations'
import { kbRoutes } from './kb'
import { bulletinsRoutes } from './bulletins'
import { advisoriesRoutes } from './advisories'
import { trainingRoutes } from './training'
import { checkupRoutes } from './checkup'
import { inboxRoutes } from './inbox'

export function mountRoutes(app: Hono<AppEnv>, db: DB) {
  app.route('/api/auth', authRoutes(db))
  app.route('/api/notifications', notificationRoutes(db))
  app.route('/api/demo', demoRoutes(db))
  app.route('/api/email', emailRoutes(db))
  app.route('/api/admin', adminRoutes(db))
  app.route('/api/scans', scansRoutes(db))
  app.route('/api/verify', verifyRoutes(db))
  app.route('/api/purge', purgeRoutes(db))
  app.route('/api/tests', testsRoutes(db))
  app.route('/api/incidents', incidentsRoutes(db))
  app.route('/api/investigations', investigationsRoutes(db))
  app.route('/api/kb', kbRoutes(db))
  app.route('/api/bulletins', bulletinsRoutes(db))
  app.route('/api/advisories', advisoriesRoutes(db))
  app.route('/api/training', trainingRoutes(db))
  app.route('/api/checkup', checkupRoutes(db))
  app.route('/api/inbox', inboxRoutes(db))
}
