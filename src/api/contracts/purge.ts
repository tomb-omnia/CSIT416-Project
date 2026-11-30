// Contracts for UC18 Purge Malicious Emails.

import type { NotifyOption } from './common'

export interface PurgeEmailsArgs extends NotifyOption {
  /** Mailbox email ids the officer selected. */
  ids: string[]
  /** Selected ids whose purge failed (partial outcome, UC18 9A1). They are not marked purged. */
  failedIds?: string[]
  /** Human-readable search criteria for the audit entry (purgeCriteriaLabel). */
  criteria: string
  reason: string
}

export interface PurgeResult {
  /** Emails actually removed and the inboxes they reached. */
  emails: number
  inboxes: number
  resolvedReportIds: string[]
}
