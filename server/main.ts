// Local API server: `npm run server:dev` (or `npm run dev:full` for app + server together).
// Never deployed (CLAUDE.md Section 3.1).

import { serve } from '@hono/node-server'
import { openDatabase, DEFAULT_DB_PATH } from './db'
import { createApp } from './index'
import { isEmpty, seedDatabase } from './seed'

// Read the same env files Vite reads, so both agree on PHISHGUARD_API_PORT. Real environment
// variables win (loadEnvFile does not overwrite them); a missing file is fine.
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file)
  } catch {
    /* no such file */
  }
}

const port = Number(process.env.PHISHGUARD_API_PORT || 8787)
// ASSUMPTION: loopback only. The API trusts the X-Demo-User header (mock auth), so it must never
// be reachable from other machines on the network.
const hostname = '127.0.0.1'

const db = await openDatabase()
if (isEmpty(db)) {
  seedDatabase(db)
  console.log('Empty database: loaded the demo seed data.')
}

serve({ fetch: createApp(db).fetch, port, hostname }, () => {
  console.log(`PhishGuard API on http://${hostname}:${port} (database: ${DEFAULT_DB_PATH})`)
})
