// Database access for the local backend (CLAUDE.md Section 3.1). One SQLite file per developer,
// built from the committed migrations and seed. Never committed.

import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'
import { publishStateChange } from './lib/events'

export type DB = DatabaseSyncType

const here = dirname(fileURLToPath(import.meta.url))
export const MIGRATIONS_DIR = join(here, 'migrations')
export const DEFAULT_DB_PATH = join(here, '..', 'data', 'phishguard.db')

/** node:sqlite ships unflagged from Node 22.13. Fail with a clear message on older versions. */
export async function loadSqlite(): Promise<typeof import('node:sqlite')> {
  try {
    return await import('node:sqlite')
  } catch {
    console.error(`PhishGuard backend needs Node.js 22.13 or newer (found ${process.version}). Update Node, or run the app in mock mode with \`npm run dev\`.`)
    process.exit(1)
  }
}

/** Open (and create if needed) a database. Use ':memory:' for tests. */
export async function openDatabase(path = DEFAULT_DB_PATH): Promise<DB> {
  const { DatabaseSync } = await loadSqlite()
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL')
  migrate(db)
  return db
}

/** Apply every migrations/NNN_*.sql file not yet recorded in schema_migrations, in name order. */
export function migrate(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  const applied = new Set((db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map((r) => r.name))
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
  for (const f of files) {
    if (applied.has(f)) continue
    tx(db, () => {
      db.exec(readFileSync(join(MIGRATIONS_DIR, f), 'utf8'))
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(f, new Date().toISOString())
    }, { bump: false })
  }
}

/**
 * Run fn in a transaction. Synchronous on purpose: never await inside (read the request body
 * first). Every write bumps the snapshot version so the client can ignore stale snapshots.
 */
export function tx<T>(db: DB, fn: () => T, opts: { bump?: boolean } = {}): T {
  let nextVersion: number | null = null
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    if (opts.bump !== false) nextVersion = bumpVersion(db)
    db.exec('COMMIT')
    if (nextVersion !== null) publishStateChange(nextVersion)
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function getVersion(db: DB): number {
  const row = db.prepare("SELECT value FROM meta WHERE key = 'version'").get() as { value: string } | undefined
  return row ? Number(row.value) : 0
}

function bumpVersion(db: DB): number {
  const row = db
    .prepare(
      "INSERT INTO meta (key, value) VALUES ('version', '1') ON CONFLICT (key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING CAST(value AS INTEGER) AS v",
    )
    .get() as { v: number }
  return row.v
}
