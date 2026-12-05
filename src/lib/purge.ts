// UC18 Purge Malicious Emails: rules shared by the mock data layer and the local backend so both
// modes mark the same mailbox rows purged and resolve the same reports.

import type { MailboxEmail, Report } from '../store/types'

export const PURGED_STATUS = 'Resolved, email has been purged'
export const PURGE_NOTICE = 'An email you reported was confirmed malicious and has been purged from all inboxes. Thank you for using Phishguard.'
export const PURGE_MESSAGES = {
  selectOne: 'Select at least 1 email',
  alreadyPurged: 'The selected emails have already been purged. Please search again.',
} as const

const mailKey = (sender: string, subject: string) => `${sender}|${subject}`.toLowerCase()

/**
 * ASSUMPTION: a partial purge (UC18 9A1, Demo Controls "Partial purge failure") fails for the last
 * selected email; every other selected email is purged. The failed one stays unpurged so "Try Again"
 * can retry it.
 */
export const pickFailedIds = (selectedIds: string[]) => (selectedIds.length ? [selectedIds[selectedIds.length - 1]] : [])

/**
 * ASSUMPTION: a newly reported email sits in the reporter's mailbox, so it can be found and purged
 * (UC18). Returns null when that sender and subject is already waiting in the mailboxes.
 */
export function mailboxEntryForReport(mailbox: MailboxEmail[], r: { id: string; sender: string; subject: string; submittedAt: string }, recipient: string): MailboxEmail | null {
  if (mailbox.some((m) => !m.purged && mailKey(m.sender, m.subject) === mailKey(r.sender, r.subject))) return null
  return { id: `M-${r.id}`, sender: r.sender, subject: r.subject, receivedAt: r.submittedAt, inboxes: 1, recipients: [recipient], purged: false }
}

export interface PurgePlan {
  /** Mailbox rows that will be marked purged (selected, not failed, not already purged). */
  purged: MailboxEmail[]
  inboxes: number
  /** Email reports matching a purged message (sender + subject) that are not yet resolved this way. */
  resolvedReportIds: string[]
  /** Each affected reporter once. */
  reporters: string[]
}

export function planPurge(mailbox: MailboxEmail[], reports: Report[], purgeIds: string[]): PurgePlan {
  const purged = mailbox.filter((m) => purgeIds.includes(m.id) && !m.purged)
  const keys = new Set(purged.map((m) => mailKey(m.sender, m.subject)))
  const resolved = reports.filter((r) => r.kind === 'email' && keys.has(mailKey(r.sender, r.subject)) && r.status !== PURGED_STATUS)
  return {
    purged,
    inboxes: purged.reduce((n, m) => n + m.inboxes, 0),
    resolvedReportIds: resolved.map((r) => r.id),
    reporters: [...new Set(resolved.map((r) => r.reporter))],
  }
}

/** Audit line for UC5, e.g. "criteria: attacker.com, 2026-11-01 to 2026-11-20". */
export function purgeCriteriaLabel(c: { sender: string; domain: string; keyword: string; start: string; end: string }) {
  return `criteria: ${[c.sender, c.domain, c.keyword, c.start && `${c.start} to ${c.end}`].filter(Boolean).join(', ')}`
}

export const purgeAuditValue = (emails: number, inboxes: number, reason: string) => `${emails} email(s), ${inboxes} inbox(es). Reason: ${reason}`
