// Tables for Site Administrator data, notifications, and phishing tests (agent A area).

import type { AuditEntry, Policies, User } from '../../src/store/types'
import type { DB } from '../db'
import { defineTable } from './define'
import { hasRole, isStaff, rolesOnly } from './visibility'

export const usersTable = defineTable({
  collection: 'users',
  table: 'users',
  order: 'append',
  cols: {
    username: { kind: 'text' },
    name: { kind: 'text' },
    email: { kind: 'text' },
    role: { kind: 'text' },
    status: { kind: 'text' },
    lastLogin: { kind: 'text' },
    group: { kind: 'text', col: 'user_group' },
    accessReview: { kind: 'text' },
    reviewLockedBy: { kind: 'text', opt: true },
    accessReviewNotes: { kind: 'json', opt: true },
  },
  visible: (items, viewer) => {
    if (hasRole(viewer, 'admin')) return items
    // Public (register page): only what UC1 live uniqueness checks need.
    // ASSUMPTION: exposing usernames and emails before login is acceptable for a local prototype.
    if (!viewer) return items.map((u): User => ({ username: u.username, email: u.email, name: '', role: 'general', status: 'Active', lastLogin: null, group: '', accessReview: 'Not Reviewed' }))
    // Directory for other roles: no access review data; emails only for staff and for yourself.
    return items.map((u): User => ({
      username: u.username,
      name: u.name,
      email: isStaff(viewer) || u.username === viewer.username ? u.email : '',
      role: u.role,
      status: u.status,
      lastLogin: u.lastLogin,
      group: u.group,
      accessReview: 'Not Reviewed',
    }))
  },
})

export const auditTable = defineTable({
  collection: 'audit',
  table: 'audit_log',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    time: { kind: 'text' },
    eventType: { kind: 'text' },
    actor: { kind: 'text' },
    actorRole: { kind: 'text' },
    ip: { kind: 'text' },
    target: { kind: 'text' },
    oldValue: { kind: 'text', opt: true },
    newValue: { kind: 'text', opt: true },
    result: { kind: 'text' },
    flagged: { kind: 'bool' },
  },
  visible: (items: AuditEntry[], viewer) => rolesOnly(items, viewer),
})

export const activityTable = defineTable({
  collection: 'activity',
  table: 'activity_log',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    type: { kind: 'text' },
    time: { kind: 'text' },
    status: { kind: 'text' },
    ip: { kind: 'text' },
    flag: { kind: 'json', opt: true },
  },
  visible: (items, viewer) => rolesOnly(items, viewer),
})

export const groupsTable = defineTable({
  collection: 'groups',
  table: 'user_groups',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    name: { kind: 'text' },
    members: { kind: 'json' },
  },
  visible: (items, viewer) => rolesOnly(items, viewer, 'trainer', 'officer'),
})

export const notificationsTable = defineTable({
  collection: 'notifications',
  table: 'notifications',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    to: { kind: 'text', col: 'recipient' },
    text: { kind: 'text' },
    at: { kind: 'text' },
    read: { kind: 'bool' },
    link: { kind: 'text', opt: true },
  },
  // Everyone, admins included, sees only their own notifications.
  visible: (items, viewer) => (viewer ? items.filter((n) => n.to === viewer.username) : []),
})

export const templatesTable = defineTable({
  collection: 'templates',
  table: 'templates',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    name: { kind: 'text' },
    subject: { kind: 'text' },
    fromName: { kind: 'text' },
    body: { kind: 'text' },
  },
  // Public too: the awareness landing page (/aware/:testId) needs no login.
  visible: (items) => items,
})

export const testsTable = defineTable({
  collection: 'tests',
  table: 'phishing_tests',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    name: { kind: 'text' },
    templateId: { kind: 'text' },
    subject: { kind: 'text' },
    groupIds: { kind: 'json' },
    status: { kind: 'text' },
    sendAt: { kind: 'text' },
    createdBy: { kind: 'text' },
    createdAt: { kind: 'text' },
    results: { kind: 'json' },
    summaries: { kind: 'json' },
  },
  // Officers and trainers see results (UC21, UC24). Everyone else, including the public
  // awareness landing page, gets the test without per-user results.
  visible: (items, viewer) => (hasRole(viewer, 'admin', 'officer', 'trainer') ? items : items.map((t) => ({ ...t, results: [], summaries: [] }))),
})

// Security policies (UC4) are a single row plus the approved registration domains list.

export function loadPolicies(db: DB): Policies {
  const row = db.prepare('SELECT * FROM policies WHERE id = 1').get() as Record<string, number> | undefined
  const domains = (db.prepare('SELECT domain FROM approved_domains ORDER BY rowid').all() as { domain: string }[]).map((d) => d.domain)
  return {
    minPasswordLength: row?.min_password_length ?? 10,
    failedAttempts: row?.failed_attempts ?? 5,
    inactivityMonths: row?.inactivity_months ?? 6,
    sessionTimeoutMinutes: row?.session_timeout_minutes ?? 30,
    approvedDomains: domains,
  }
}

/** Replace the policy row and the approved domain list. Call inside tx(). */
export function savePolicies(db: DB, p: Policies) {
  db.prepare(
    `INSERT INTO policies (id, min_password_length, failed_attempts, inactivity_months, session_timeout_minutes) VALUES (1, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET min_password_length = excluded.min_password_length, failed_attempts = excluded.failed_attempts,
       inactivity_months = excluded.inactivity_months, session_timeout_minutes = excluded.session_timeout_minutes`,
  ).run(p.minPasswordLength, p.failedAttempts, p.inactivityMonths, p.sessionTimeoutMinutes)
  db.exec('DELETE FROM approved_domains')
  const st = db.prepare('INSERT INTO approved_domains (domain) VALUES (?)')
  for (const d of p.approvedDomains) st.run(d)
}
