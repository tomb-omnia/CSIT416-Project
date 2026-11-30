// UC29 Report Phone/Text Phishing Incident and UC30 Review Incoming Incidents: rules shared by the
// mock data layer and the local backend.

import type { IncidentReport } from '../store/types'
import * as V from './validators'

export type IncidentType = IncidentReport['incidentType']
export type IncidentClassification = NonNullable<IncidentReport['classification']>

export const INCIDENT_TYPES: IncidentType[] = ['Phone Call', 'Text Message']
export const INCIDENT_CLASSES: IncidentClassification[] = ['Confirmed Phishing', 'Not Phishing', 'Needs further investigation']

export const INCIDENT_MESSAGES = {
  /** UC29 6A2 */
  duplicate: 'This incident has already been reported.',
  typeRequired: 'Please select an incident type.',
  /** UC30 7A1 */
  locked: 'This incident is currently being reviewed by another cybersecurity officer.',
  unavailable: 'Incident report unavailable. Please refresh the incident list.',
  classRequired: 'Please select an incident classification before submitting.',
  notReviewer: 'Begin the review before submitting it.',
} as const

/** First failing UC29 rule as [field, message], or null. */
export function incidentError(a: { incidentType: string; phone: string | null; occurredAt: string; description: string }): [string, string] | null {
  if (!INCIDENT_TYPES.includes(a.incidentType as IncidentType)) return ['incidentType', INCIDENT_MESSAGES.typeRequired]
  const p = V.phone(a.phone ?? '', a.phone === null)
  if (p) return ['phone', p]
  const w = V.incidentDateTime(a.occurredAt ?? '')
  if (w) return ['occurredAt', w]
  const d = V.incidentDescription(a.description ?? '')
  if (d) return ['description', d]
  return null
}

export const newIncidentNotice = (type: string, id: string) => `New ${type.toLowerCase()} incident ${id} is pending review.`

/** UC30: Needs further investigation keeps the report Under Review; the others resolve it. */
export const reviewedStatus = (cls: IncidentClassification) => (cls === 'Needs further investigation' ? 'Under Review' : 'Resolved')
export const incidentReviewedNotice = (id: string, status: string) => `Your incident report (${id}) status has been updated to ${status}.`
