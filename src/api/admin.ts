// Site Administrator actions: UC3 Manage User Account, UC4 Security Policies, UC5 Audit Log,
// UC34 Conduct Access Review, UC35 Monitor System Activity Logs. Server: server/routes/admin.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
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
} from './contracts/admin'
import { nowIso } from '../lib/dates'
import { policyChanges } from '../lib/policyChanges'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import { ROLE_LABEL, type Role } from '../store/types'

const ASSIGNABLE: Role[] = ['general', 'trainer', 'officer']

export const admin = {
  /** UC3: role change (notifies the user), deactivate, reactivate, delete. */
  manageUser: defineAction<ManageUserArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (a.username === me.username) throw new ApiError('FORBIDDEN', ADMIN_MESSAGES.ownAccount)
      const u = ctx.getState().users.find((x) => x.username === a.username)
      if (!u) throw new ApiError('NOT_FOUND', ADMIN_MESSAGES.userUnavailable)
      if (a.action === 'role' && (!a.newRole || !ASSIGNABLE.includes(a.newRole))) throw new ApiError('VALIDATION', ADMIN_MESSAGES.assignableRoles, 'newRole')
      ctx.mutate((s) => {
        const x = s.users.find((y) => y.username === u.username)
        if (!x) return
        if (a.action === 'role') {
          const newRole = a.newRole!
          pushAudit(s, me, 'Role Changed', x.username, { oldValue: ROLE_LABEL[x.role], newValue: ROLE_LABEL[newRole] })
          pushNotification(s, x.username, `Your role has been changed from ${ROLE_LABEL[x.role]} to ${ROLE_LABEL[newRole]}.`)
          x.role = newRole
        } else if (a.action === 'deactivate') {
          pushAudit(s, me, 'Account Deactivated', x.username, { oldValue: x.status, newValue: 'Deactivated' })
          x.status = 'Deactivated'
        } else if (a.action === 'reactivate') {
          pushAudit(s, me, 'Account Reactivated', x.username, { oldValue: x.status, newValue: 'Active' })
          x.status = 'Active'
        } else {
          pushAudit(s, me, 'Account Deleted', x.username, { oldValue: `${ROLE_LABEL[x.role]}, ${x.status}`, newValue: 'Deleted' })
          s.users = s.users.filter((y) => y.username !== x.username)
          for (const g of s.groups) g.members = g.members.filter((m) => m !== x.username)
        }
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/users/manage', a)
    },
  }),

  /** UC4: save policies; one 'Policy Changed' audit entry per changed setting. */
  updatePolicies: defineAction<UpdatePoliciesArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!a.approvedDomains.length) throw new ApiError('VALIDATION', ADMIN_MESSAGES.domainRequired, 'approvedDomains')
      const changes = policyChanges(ctx.getState().policies, a)
      if (!changes.length) return
      ctx.mutate((s) => {
        s.policies = { ...a, approvedDomains: [...a.approvedDomains] }
        for (const [label, oldValue, newValue] of changes) pushAudit(s, me, 'Policy Changed', label, { oldValue, newValue })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/policies', a)
    },
  }),

  /** UC5: flag an audit entry (Flagged Audit Entries). */
  flagAuditEntry: defineAction<FlagAuditArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const e = ctx.getState().audit.find((x) => x.id === a.id)
      if (!e) throw new ApiError('NOT_FOUND', ADMIN_MESSAGES.auditNotFound)
      if (e.flagged) throw new ApiError('CONFLICT', ADMIN_MESSAGES.auditAlreadyFlagged)
      ctx.mutate((s) => {
        const x = s.audit.find((y) => y.id === a.id)
        if (x) x.flagged = true
        pushAudit(s, me, 'Audit Entry Flagged', a.id)
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/audit/flag', a)
    },
  }),

  /** UC5: record that the (browser-built) CSV export happened. */
  recordAuditExport: defineAction<RecordAuditExportArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      ctx.mutate((s) => pushAudit(s, me, 'Audit Export', a.fileName, { newValue: `${a.count} record(s)` }))
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/audit/export', a)
    },
  }),

  /** UC34: claim the review lock; CONFLICT if another administrator holds it (7A1). */
  beginAccessReview: defineAction<BeginAccessReviewArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const u = ctx.getState().users.find((x) => x.username === a.username)
      if (!u) throw new ApiError('NOT_FOUND', ADMIN_MESSAGES.userUnavailable)
      if (u.accessReview === 'Under Review' && u.reviewLockedBy && u.reviewLockedBy !== me.username) throw new ApiError('CONFLICT', ADMIN_MESSAGES.reviewLocked)
      ctx.mutate((s) => {
        const x = s.users.find((y) => y.username === a.username)
        if (x) {
          x.accessReview = 'Under Review'
          x.reviewLockedBy = me.username
        }
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/access-review/begin', a)
    },
  }),

  /** UC34: submit the review; only the lock holder may. */
  submitAccessReview: defineAction<SubmitAccessReviewArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!(ACCESS_REVIEW_CLASSES as readonly string[]).includes(a.classification)) throw new ApiError('VALIDATION', ADMIN_MESSAGES.classification, 'cls')
      const u = ctx.getState().users.find((x) => x.username === a.username)
      if (!u) throw new ApiError('NOT_FOUND', ADMIN_MESSAGES.userUnavailable)
      if (u.accessReview !== 'Under Review' || u.reviewLockedBy !== me.username) throw new ApiError('CONFLICT', ADMIN_MESSAGES.reviewLocked)
      const status = a.classification === 'Access Approved' ? 'Completed' : 'Action Required'
      const at = nowIso()
      ctx.mutate((s) => {
        const x = s.users.find((y) => y.username === a.username)
        if (x) {
          x.accessReview = status
          x.reviewLockedBy = undefined
          x.accessReviewNotes = { classification: a.classification, notes: a.notes, by: me.username, at }
        }
        pushAudit(s, me, 'Access Review Completed', a.username, { oldValue: 'Under Review', newValue: `${status} (${a.classification})` })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/access-review/submit', a)
    },
  }),

  /** UC35: flag an activity entry; CONFLICT when already flagged (10A2). */
  flagActivity: defineAction<FlagActivityArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!(ACTIVITY_FLAG_REASONS as readonly string[]).includes(a.reason)) throw new ApiError('VALIDATION', ADMIN_MESSAGES.activityReason, 'reason')
      const x = ctx.getState().activity.find((y) => y.id === a.id)
      if (!x) throw new ApiError('NOT_FOUND', ADMIN_MESSAGES.activityUnavailable)
      if (x.flag) throw new ApiError('CONFLICT', ADMIN_MESSAGES.activityAlreadyFlagged)
      const flag = { reason: a.reason, notes: a.notes, by: me.username, at: nowIso() }
      ctx.mutate((s) => {
        const y = s.activity.find((z) => z.id === a.id)
        if (y) y.flag = flag
        pushAudit(s, me, 'Activity Flagged', a.id, { newValue: a.reason })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/admin/activity/flag', a)
    },
  }),
}
