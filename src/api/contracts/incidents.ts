// Contracts for UC29 Report Phone/Text Phishing Incident and UC30 Review Incoming Incidents.

import type { NotifyOption } from './common'
import type { IncidentClassification, IncidentType } from '../../lib/incidents'

export interface SubmitIncidentArgs extends NotifyOption {
  incidentType: IncidentType
  /** null = "Unknown/Blocked Number". */
  phone: string | null
  /** ISO timestamp of when the call or text happened. */
  occurredAt: string
  description: string
}

/** UC30: claim the review (status Under Review, reviewer = you). */
export interface BeginIncidentReviewArgs {
  id: string
}

export interface SubmitIncidentReviewArgs extends NotifyOption {
  id: string
  classification: IncidentClassification
  notes: string
}

export { INCIDENT_MESSAGES } from '../../lib/incidents'
