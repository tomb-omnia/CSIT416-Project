// Contracts for UC28 Publish Cyber Security Advisories.

import type { Severity } from '../../store/types'
import type { NotifyOption } from './common'

/** Create (no id) or update an advisory, as a Draft or Published. */
export interface SaveAdvisoryArgs extends NotifyOption {
  id?: string
  status: 'Draft' | 'Published'
  title: string
  severity: Severity
  audience: string[]
  summary: string
  details: string
  actions: string[]
  references: string[]
  /** ISO instant (local midnight of the chosen day). */
  effectiveDate: string
  requireAck: boolean
}

export interface AcknowledgeAdvisoryArgs {
  id: string
}

export const ADVISORY_MESSAGES = {
  unavailable: 'This advisory is not available.',
} as const
