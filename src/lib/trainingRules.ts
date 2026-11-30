// Shared training rules (UC9, UC10, UC22, UC23): eligibility, checks, and the notification / audit
// wording. Pure, used by the mock data layer and the local backend.

import type { Assignment, TrainingModule, User } from '../store/types'
import type { AssignmentFlow } from '../api/contracts/training'
import { TRAINING_MESSAGES as M } from '../api/contracts/training'
import { fmtDate } from './dates'

/** Split selected users the way the assignment pages do: inactive, already assigned (not completed), eligible. */
export function splitAssignees(users: User[], assignments: Assignment[], moduleId: string, usernames: string[]) {
  const unique = Array.from(new Set(usernames))
  const inactive = unique.filter((u) => users.find((x) => x.username === u)?.status !== 'Active')
  const already = unique.filter((u) => !inactive.includes(u) && assignments.some((a) => a.username === u && a.moduleId === moduleId && a.status !== 'Completed'))
  const eligible = unique.filter((u) => !inactive.includes(u) && !already.includes(u))
  return { inactive, already, eligible }
}

/** Deadline check on an ISO timestamp (the page sends the chosen date at 23:59 local time). */
export function checkDeadlineIso(deadline: string | null, required: boolean, now = Date.now()): string | null {
  if (!deadline) return required ? M.deadlineRequired : null
  const t = new Date(deadline).getTime()
  if (Number.isNaN(t) || t <= now) return M.invalidDeadline
  return null
}

/** Module checks for an assignment flow; null when the module can be assigned. */
export function checkAssignableModule(flow: AssignmentFlow, mod: TrainingModule | undefined): string | null {
  if (!mod) return M.moduleNotFound
  if (!mod.available) return M.moduleUnavailable
  if (flow !== 'standard' && mod.kind !== flow) return M.moduleUnavailable
  return null
}

export function assignmentNotification(flow: AssignmentFlow, title: string, deadline: string | null) {
  if (flow === 'remedial') return `New remedial training assigned: ${title}`
  if (flow === 'awareness') return `New security awareness training assigned: ${title}`
  return `New training assigned: ${title} (due ${fmtDate(deadline)})`
}

export const assignmentAuditEvent = (flow: AssignmentFlow) =>
  flow === 'remedial' ? 'Remedial Training Assigned' : flow === 'awareness' ? 'Awareness Training Assigned' : 'Training Assigned'

export const deadlineNotification = (title: string | undefined, deadline: string | null) => `The deadline for "${title}" is now ${fmtDate(deadline)}.`
