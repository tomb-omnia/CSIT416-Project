// `npm run db:seed`: delete the local database file and rebuild it from migrations + seed.

import { rmSync } from 'node:fs'
import { DEFAULT_DB_PATH, openDatabase } from './db'
import { seedDatabase } from './seed'

for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(DEFAULT_DB_PATH + suffix, { force: true })
const db = await openDatabase()
seedDatabase(db)
const count = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n
console.log(`Seeded ${DEFAULT_DB_PATH}: ${count('users')} users, ${count('reports')} reports, ${count('audit_log')} audit entries, ${count('activity_log')} activity entries.`)
db.close()
