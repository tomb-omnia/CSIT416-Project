// Audit (UC5), activity (UC35), and notification writes. Call inside tx() so they commit with
// the change they describe. Shapes come from src/lib/effects.ts, shared with mock mode.

import type { SQLInputValue } from 'node:sqlite'
import type { User } from '../../src/store/types'
import { makeActivity, makeAuditEntry, makeNotification, type AuditExtra } from '../../src/lib/effects'
import { nextSeqId, uid } from '../../src/lib/ids'
import { nowIso } from '../../src/lib/dates'
import type { DB } from '../db'
import { insertItem } from '../tables/define'
import { activityTable, auditTable, notificationsTable } from '../tables'

/** Next sequential id for a table column, e.g. nextId(db, 'audit_log', 'id', 'AUD'). */
export function nextId(db: DB, table: string, column: string, prefix: string, width = 4) {
  const ids = (db.prepare(`SELECT ${column} AS id FROM ${table} WHERE ${column} LIKE ?`).all(`${prefix}-%`) as { id: string }[]).map((r) => r.id)
  return nextSeqId(prefix, ids, width)
}

/** Random 8-digit numeric report id not already used (UC15, UC29). */
export function newReportId(db: DB): string {
  const exists = db.prepare('SELECT 1 FROM reports WHERE id = ?')
  for (;;) {
    const id = String(10000000 + Math.floor(Math.random() * 90000000))
    if (!exists.get(id)) return id
  }
}

export function writeAudit(db: DB, actor: Pick<User, 'username' | 'role'> | null, eventType: string, target: string, extra: AuditExtra = {}) {
  insertItem(db, auditTable, makeAuditEntry(nextId(db, 'audit_log', 'id', 'AUD'), nowIso(), actor, eventType, target, extra))
}

export function logActivity(db: DB, username: string, type: string, status: 'Success' | 'Failure' = 'Success') {
  insertItem(db, activityTable, makeActivity(nextId(db, 'activity_log', 'id', 'LOG'), nowIso(), username, type, status))
}

export function notify(db: DB, to: string | string[], text: string, link?: string) {
  for (const t of Array.isArray(to) ? to : [to]) insertItem(db, notificationsTable, makeNotification(uid('N'), nowIso(), t, text, link))
}

/** Usernames with a role, e.g. every officer to notify about a new report. */
export function usernamesWithRole(db: DB, role: User['role'], activeOnly = false): string[] {
  const sql = `SELECT username FROM users WHERE role = ?${activeOnly ? " AND status = 'Active'" : ''} ORDER BY rowid`
  return (db.prepare(sql).all(role as SQLInputValue) as { username: string }[]).map((r) => r.username)
}
