// Site Administrator routes: UC3 Manage User Account, UC4 Manage Security Policies, UC5 Audit Log,
// UC34 Conduct Access Review, UC35 Monitor System Activity Logs. Pattern: routes/email.ts.

import { Hono } from 'hono'
import {
  ACCESS_REVIEW_CLASSES,
  ACTIVITY_FLAG_REASONS,
  ADMIN_MESSAGES,
  type BeginAccessReviewArgs,
  type FlagActivityArgs,
  type FlagAuditArgs,
  type ManageUserArgs,
  type RecordAuditExportArgs,
  type SubmitAccessReviewArgs,
  type UpdatePoliciesArgs,
} from '../../src/api/contracts/admin'
import * as V from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import { policyChanges } from '../../src/lib/policyChanges'
import { ROLE_LABEL, type Role } from '../../src/store/types'
import { requireRole, revokeUserSessions, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, conflict, forbidden, notFound } from '../lib/errors'
import { notify, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { loadItems } from '../tables/define'
import { groupsTable, loadPolicies, savePolicies, usersTable } from '../tables'

const ASSIGNABLE: Role[] = ['general', 'trainer', 'officer'] // Section 9: Site Administrator is not offered

export function adminRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // UC3: change role, deactivate, reactivate, or delete an account.
  r.post('/users/manage', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<ManageUserArgs>(c)
    if (a.username === me.username) throw forbidden(ADMIN_MESSAGES.ownAccount)
    tx(db, () => {
      const u = loadItems(db, usersTable, 'username = ?', a.username)[0]
      if (!u) throw notFound(ADMIN_MESSAGES.userUnavailable)
      switch (a.action) {
        case 'role': {
          if (!a.newRole || !ASSIGNABLE.includes(a.newRole)) throw badRequest(ADMIN_MESSAGES.assignableRoles, 'newRole')
          db.prepare('UPDATE users SET role = ? WHERE username = ?').run(a.newRole, u.username)
          writeAudit(db, me, 'Role Changed', u.username, { oldValue: ROLE_LABEL[u.role], newValue: ROLE_LABEL[a.newRole] })
          notify(db, u.username, `Your role has been changed from ${ROLE_LABEL[u.role]} to ${ROLE_LABEL[a.newRole]}.`)
          break
        }
        case 'deactivate':
          db.prepare("UPDATE users SET status = 'Deactivated' WHERE username = ?").run(u.username)
          revokeUserSessions(db, u.username)
          writeAudit(db, me, 'Account Deactivated', u.username, { oldValue: u.status, newValue: 'Deactivated' })
          break
        case 'reactivate':
          db.prepare("UPDATE users SET status = 'Active' WHERE username = ?").run(u.username)
          db.prepare('UPDATE user_credentials SET failed_attempts = 0, locked_at = NULL, updated_at = ? WHERE username = ?').run(nowIso(), u.username)
          writeAudit(db, me, 'Account Reactivated', u.username, { oldValue: u.status, newValue: 'Active' })
          break
        case 'delete': {
          db.prepare('DELETE FROM users WHERE username = ?').run(u.username)
          db.prepare('DELETE FROM user_credentials WHERE username = ?').run(u.username)
          revokeUserSessions(db, u.username)
          // History (reports, audit, articles) keeps the username text; group membership goes.
          const update = db.prepare('UPDATE user_groups SET members = ? WHERE id = ?')
          for (const g of loadItems(db, groupsTable)) if (g.members.includes(u.username)) update.run(JSON.stringify(g.members.filter((m) => m !== u.username)), g.id)
          writeAudit(db, me, 'Account Deleted', u.username, { oldValue: `${ROLE_LABEL[u.role]}, ${u.status}`, newValue: 'Deleted' })
          break
        }
        default:
          throw badRequest('Unknown account action.')
      }
    })
    return c.json({ ok: true })
  })

  // UC4: save policies; one audit entry per changed setting, computed from the stored values.
  r.post('/policies', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<UpdatePoliciesArgs>(c)
    check(V.wholeInRange(String(a.minPasswordLength), 8, 20), 'minPasswordLength')
    check(V.wholeInRange(String(a.failedAttempts), 5, 10), 'failedAttempts')
    check(V.wholeInRange(String(a.inactivityMonths), 3, 12), 'inactivityMonths')
    check(V.wholeInRange(String(a.sessionTimeoutMinutes), 15, 1440), 'sessionTimeoutMinutes')
    const domains = (a.approvedDomains ?? []).map((d) => d.trim().toLowerCase())
    if (!domains.length) throw badRequest(ADMIN_MESSAGES.domainRequired, 'approvedDomains')
    domains.forEach((d, i) => check(V.approvedDomain(d, domains.filter((_, j) => j !== i)), 'approvedDomains'))
    const next = {
      minPasswordLength: Number(a.minPasswordLength),
      failedAttempts: Number(a.failedAttempts),
      inactivityMonths: Number(a.inactivityMonths),
      sessionTimeoutMinutes: Number(a.sessionTimeoutMinutes),
      approvedDomains: domains,
    }
    tx(db, () => {
      const changes = policyChanges(loadPolicies(db), next)
      if (!changes.length) return
      savePolicies(db, next)
      for (const [label, oldValue, newValue] of changes) writeAudit(db, me, 'Policy Changed', label, { oldValue, newValue })
    })
    return c.json({ ok: true })
  })

  // UC5: flag an entry (moves it to Flagged Audit Entries).
  r.post('/audit/flag', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<FlagAuditArgs>(c)
    tx(db, () => {
      const changed = db.prepare('UPDATE audit_log SET flagged = 1 WHERE id = ? AND flagged = 0').run(a.id).changes
      if (!changed) throw db.prepare('SELECT 1 FROM audit_log WHERE id = ?').get(a.id) ? conflict(ADMIN_MESSAGES.auditAlreadyFlagged) : notFound(ADMIN_MESSAGES.auditNotFound)
      writeAudit(db, me, 'Audit Entry Flagged', a.id)
    })
    return c.json({ ok: true })
  })

  // UC5: the CSV is built in the browser; the export itself is recorded here.
  r.post('/audit/export', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<RecordAuditExportArgs>(c)
    if (!/^audit_log_[\d-]+_[\d-]+\.csv$/.test(a.fileName ?? '')) throw badRequest('Invalid export file name.', 'fileName')
    tx(db, () => writeAudit(db, me, 'Audit Export', a.fileName, { newValue: `${Number(a.count) || 0} record(s)` }))
    return c.json({ ok: true })
  })

  // UC34: claim the review lock unless another administrator holds it (7A1).
  r.post('/access-review/begin', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<BeginAccessReviewArgs>(c)
    tx(db, () => {
      if (!db.prepare('SELECT 1 FROM users WHERE username = ?').get(a.username)) throw notFound(ADMIN_MESSAGES.userUnavailable)
      const changed = db
        .prepare(
          `UPDATE users SET access_review = 'Under Review', review_locked_by = ?
           WHERE username = ? AND NOT (access_review = 'Under Review' AND review_locked_by IS NOT NULL AND review_locked_by <> ?)`,
        )
        .run(me.username, a.username, me.username).changes
      if (!changed) throw conflict(ADMIN_MESSAGES.reviewLocked)
    })
    return c.json({ ok: true })
  })

  // UC34: submit; only the administrator holding the lock can.
  r.post('/access-review/submit', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<SubmitAccessReviewArgs>(c)
    if (!(ACCESS_REVIEW_CLASSES as readonly string[]).includes(a.classification)) throw badRequest(ADMIN_MESSAGES.classification, 'cls')
    check(V.reviewNotesUC34(a.notes ?? ''), 'notes')
    const status = a.classification === 'Access Approved' ? 'Completed' : 'Action Required'
    tx(db, () => {
      const notes = { classification: a.classification, notes: a.notes, by: me.username, at: nowIso() }
      const changed = db
        .prepare(
          `UPDATE users SET access_review = ?, review_locked_by = NULL, access_review_notes = ?
           WHERE username = ? AND access_review = 'Under Review' AND review_locked_by = ?`,
        )
        .run(status, JSON.stringify(notes), a.username, me.username).changes
      if (!changed) throw db.prepare('SELECT 1 FROM users WHERE username = ?').get(a.username) ? conflict(ADMIN_MESSAGES.reviewLocked) : notFound(ADMIN_MESSAGES.userUnavailable)
      writeAudit(db, me, 'Access Review Completed', a.username, { oldValue: 'Under Review', newValue: `${status} (${a.classification})` })
    })
    return c.json({ ok: true })
  })

  // UC35: flag an activity log entry; already flagged (10A2) is a conflict.
  r.post('/activity/flag', async (c) => {
    const me = requireRole(c.var.viewer, 'admin')
    const a = await body<FlagActivityArgs>(c)
    if (!(ACTIVITY_FLAG_REASONS as readonly string[]).includes(a.reason)) throw badRequest(ADMIN_MESSAGES.activityReason, 'reason')
    check(V.reviewNotesUC34(a.notes ?? ''), 'notes')
    tx(db, () => {
      const flag = { reason: a.reason, notes: a.notes, by: me.username, at: nowIso() }
      const changed = db.prepare('UPDATE activity_log SET flag = ? WHERE id = ? AND flag IS NULL').run(JSON.stringify(flag), a.id).changes
      if (!changed) throw db.prepare('SELECT 1 FROM activity_log WHERE id = ?').get(a.id) ? conflict(ADMIN_MESSAGES.activityAlreadyFlagged) : notFound(ADMIN_MESSAGES.activityUnavailable)
      writeAudit(db, me, 'Activity Flagged', a.id, { newValue: a.reason })
    })
    return c.json({ ok: true })
  })

  return r
}
