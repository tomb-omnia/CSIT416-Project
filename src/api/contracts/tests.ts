// Contracts for UC21 Create Phishing Test and UC24 Analyze Phishing Test Results.

import type { PhishingTest } from '../../store/types'

export interface CreateTestArgs {
  name: string
  templateId: string
  subject: string
  groupIds: string[]
  mode: 'now' | 'schedule'
  /** ISO time; required when mode is 'schedule'. */
  sendAt?: string
  /** The page's simulate('email') failed (Demo Controls): save as Draft (UC21 alternate). */
  emailFailed?: boolean
}

export interface CreateTestResult {
  id: string
  status: PhishingTest['status']
  recipients: number
}

export interface SaveSummaryArgs {
  testId: string
}

export const TEST_MESSAGES = {
  template: 'Please select a template.',
  groups: 'Select at least one user group',
  noActive: 'The selected groups contain no active users.',
  notSent: 'Select a test that has been sent. The results for this test could not be retrieved.',
} as const
