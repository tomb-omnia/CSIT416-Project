// Contracts for the DB-backed User Inbox and live phishing test tracking.

export interface MarkInboxReadArgs {
  id: string
}

export interface ClickInboxLinkArgs {
  id: string
}
export interface ClickInboxLinkResult {
  testId?: string
  resetToken?: string
  email?: string
}

export interface ReportInboxEmailArgs {
  id: string
  notify?: boolean
}
export interface ReportInboxEmailResult {
  simulated: boolean
  reportId?: string
}
