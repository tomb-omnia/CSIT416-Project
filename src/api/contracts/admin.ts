// Contracts for the Site Administrator unit: UC3 Manage User Account, UC4 Security Policies,
// UC5 Audit Log, UC34 Conduct Access Review, UC35 Monitor System Activity Logs.

import type { Policies, Role } from '../../store/types'

export type UserAction = 'role' | 'deactivate' | 'reactivate' | 'delete'

export interface ManageUserArgs {
  username: string
  action: UserAction
  /** Required for action 'role'. Section 9: Site Administrator is not offered. */
  newRole?: Role
}

export type UpdatePoliciesArgs = Policies

export interface FlagAuditArgs {
  id: string
}

export interface RecordAuditExportArgs {
  fileName: string
  count: number
}

export const ACCESS_REVIEW_CLASSES = ['Access Approved', 'Access Modification Required', 'Further Investigation Required'] as const

export interface BeginAccessReviewArgs {
  username: string
}

export interface SubmitAccessReviewArgs {
  username: string
  classification: string
  notes: string
}

export const ACTIVITY_FLAG_REASONS = ['Suspicious Login Activity', 'Repeated Failed Login Attempts', 'Unauthorized Access Attempt', 'Other Suspicious Activity'] as const

export interface FlagActivityArgs {
  id: string
  reason: string
  notes: string
}

/** Exact UC strings returned by the server and thrown by the mock layer. */
export const ADMIN_MESSAGES = {
  // ASSUMPTION: UC3 hides the actor's own account; the server rejects it with this message.
  ownAccount: 'You cannot change your own account.',
  assignableRoles: 'Choose General User, Training Coordinator, or Cybersecurity Officer.',
  userUnavailable: 'User Account Unavailable. Please Refresh the Account List.',
  reviewLocked: 'This Account Is Currently Being Reviewed by Another Administrator.',
  classification: 'Please Select an Access Review Classification.',
  activityUnavailable: 'Activity Log Unavailable. Please Refresh the Activity List.',
  activityReason: 'Please Select a Reason for Flagging This Activity.',
  activityAlreadyFlagged: 'This Activity Has Already Been Flagged for Investigation.',
  // ASSUMPTION: UC5 does not word a re-flag; the button is hidden for flagged entries.
  auditAlreadyFlagged: 'This record has already been flagged.',
  auditNotFound: 'Audit record not found.',
  domainRequired: 'At least one approved domain is required.',
} as const
