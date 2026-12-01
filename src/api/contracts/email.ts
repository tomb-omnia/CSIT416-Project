// Contracts for UC15 Report Suspicious Email, UC19 Classify Reported Emails, UC20 Domain Blocklist.

import type { NotifyOption } from './common'

export interface SubmitEmailReportArgs extends NotifyOption {
  sender: string
  subject: string
  content: string
}

export type EmailClassification = 'Phishing' | 'Spam' | 'Legitimate'

export interface ClassifyEmailArgs extends NotifyOption {
  id: string
  classification: EmailClassification
  notes: string
}

/** UC19 3A1: the officer opened a report another officer already classified. */
export interface OpenForClassifyArgs {
  id: string
}

export interface BlockDomainArgs {
  domain: string
  reason: string
}

export interface UnblockDomainArgs {
  domain: string
}

/** Exact UC strings returned by the server and thrown by the mock layer. */
export const EMAIL_MESSAGES = {
  duplicate: 'This email has already been reported. Our team is aware of the issue and is working on a resolution.',
  alreadyClassified: 'This report has already been classified. Please refresh the page.',
} as const
