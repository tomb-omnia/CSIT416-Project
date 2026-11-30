// UC4: the old/new summary of changed security policies. Shared by the review dialog, the mock
// data layer, and the local backend, which writes one 'Policy Changed' audit entry per row.

import type { Policies } from '../store/types'

export const fmtMinutes = (m: number) => (m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m} minutes`)

/** [setting label, old value, new value] for every setting that differs. */
export function policyChanges(p: Policies, n: Policies): [string, string, string][] {
  const changes: [string, string, string][] = []
  if (n.minPasswordLength !== p.minPasswordLength) changes.push(['Minimum Password Length', `${p.minPasswordLength}`, `${n.minPasswordLength}`])
  if (n.failedAttempts !== p.failedAttempts) changes.push(['Failed login attempts before deactivation', `${p.failedAttempts}`, `${n.failedAttempts}`])
  if (n.inactivityMonths !== p.inactivityMonths) changes.push(['Months of inactivity before deactivation', `${p.inactivityMonths}`, `${n.inactivityMonths}`])
  if (n.sessionTimeoutMinutes !== p.sessionTimeoutMinutes) changes.push(['Session Timeout', fmtMinutes(p.sessionTimeoutMinutes), fmtMinutes(n.sessionTimeoutMinutes)])
  if (n.approvedDomains.join(',') !== p.approvedDomains.join(',')) changes.push(['Approved Registration Domains', p.approvedDomains.join(', '), n.approvedDomains.join(', ') || '(none)'])
  return changes
}
