// Rebuild the database contents from src/store/seed.ts, the single source of demo data.
// Used by `npm run db:seed`, by POST /api/demo/reset, by first start on an empty database, and by tests.

import { createSeed } from '../src/store/seed'
import type { DemoState } from '../src/store/types'
import { tx, type DB } from './db'
import { insertCollection, type ArrayCollection, type ItemOf } from './tables/define'
import { savePolicies, TABLES } from './tables'

const CHILD_TABLES = ['article_ratings', 'advisory_acks']

/** Replace all data with a fresh seed (or the given state). Keeps meta.version increasing. */
export function seedDatabase(db: DB, state: DemoState = createSeed()) {
  tx(db, () => {
    for (const t of CHILD_TABLES) db.exec(`DELETE FROM ${t}`)
    for (const def of [...TABLES].reverse()) db.exec(`DELETE FROM ${def.table}`)
    db.exec('DELETE FROM approved_domains')
    db.exec('DELETE FROM policies')
    savePolicies(db, state.policies)
    for (const def of TABLES) insertCollection(db, def, state[def.collection] as ItemOf<ArrayCollection>[])
  })
}

export function isEmpty(db: DB) {
  return !(db.prepare('SELECT 1 FROM users LIMIT 1').get())
}
