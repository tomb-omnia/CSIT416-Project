// UC27 Investigate Phishing Incident: case rules shared by the mock data layer and the local
// backend. Each apply* function changes an Investigation object in place (a mutate draft in mock
// mode, a row loaded from SQLite on the server) and writes the same timeline entries.

import type { CaseStatus, Investigation, Report, Severity } from '../store/types'
import { nowIso } from './dates'
import { uid } from './ids'
import * as V from './validators'

export const INVESTIGATION_MESSAGES = {
  notFound: 'This investigation could not be found.',
  closed: 'This investigation is closed and can no longer be changed.',
  findingsRequired: 'Investigation findings are required.',
  reportNotFound: 'No report found with that Report ID.',
  alreadyLinked: 'This report is already linked.',
  duplicateIndicator: 'This indicator is already listed.',
  indicatorRequired: 'Enter an indicator value.',
  duplicateUser: 'This user is already listed with that relation.',
  noAffectedUsers: 'Add affected users before requesting remedial training.',
} as const

export type RuleCode = 'VALIDATION' | 'DUPLICATE' | 'CONFLICT' | 'NOT_FOUND'
export interface RuleError {
  code: RuleCode
  message: string
  field?: string
}
const rule = (code: RuleCode, message: string, field?: string): RuleError => ({ code, message, field })

export const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Critical']
/** Statuses an officer may set with findings; Closed only through Close Investigation. */
export const FINDINGS_STATUSES: CaseStatus[] = ['Open', 'In Progress', 'Contained']
export type IndicatorKind = Investigation['indicators'][number]['kind']
export type Relation = Investigation['affectedUsers'][number]['relation']
export const INDICATOR_KINDS: IndicatorKind[] = ['Sender', 'Domain', 'URL', 'Phone']
export const RELATIONS: Relation[] = ['Received', 'Clicked', 'Reported']

export function addTimeline(inv: Investigation, by: string, text: string, auto = true) {
  inv.timeline.push({ id: uid('t'), at: nowIso(), by, text, auto })
}

/** Any change requires an existing, open case. */
export const checkEditable = (inv: Investigation | undefined): RuleError | null =>
  !inv ? rule('NOT_FOUND', INVESTIGATION_MESSAGES.notFound) : inv.status === 'Closed' ? rule('CONFLICT', INVESTIGATION_MESSAGES.closed) : null

// ---- Open ----

export interface NewCaseInput {
  title: string
  severity: Severity
  description: string
}

export function checkNewCase(a: NewCaseInput): RuleError | null {
  const t = V.lengthBetween('Title', a.title ?? '', 5, 100)
  if (t) return rule('VALIDATION', t, 'title')
  const d = V.lengthBetween('Description', a.description ?? '', 20, 1500)
  if (d) return rule('VALIDATION', d, 'description')
  return checkSeverity(a.severity)
}

/** A new case, prefilled from the report it was opened from (UC19 / UC30 follow-ups). */
export function newInvestigation(id: string, a: NewCaseInput, by: string, rep?: Report): Investigation {
  const inv: Investigation = {
    id,
    title: a.title.trim(),
    severity: a.severity,
    description: a.description.trim(),
    status: 'Open',
    assignedTo: by,
    openedAt: nowIso(),
    reportIds: rep ? [rep.id] : [],
    affectedUsers: rep ? [{ username: rep.reporter, relation: 'Reported' }] : [],
    timeline: [],
    indicators:
      rep?.kind === 'email'
        ? [
            { id: uid('i'), kind: 'Sender', value: rep.sender },
            { id: uid('i'), kind: 'Domain', value: rep.sender.split('@')[1] ?? '' },
          ]
        : rep?.kind === 'incident' && rep.phone
          ? [{ id: uid('i'), kind: 'Phone', value: rep.phone }]
          : [],
  }
  addTimeline(inv, by, rep ? `Investigation opened from report ${rep.id}.` : 'Investigation opened.')
  return inv
}

// ---- Findings (UC27 steps 8 to 12) ----

export function checkFindings(note: string, status: string | undefined): RuleError | null {
  if (!(note ?? '').trim()) return rule('VALIDATION', INVESTIGATION_MESSAGES.findingsRequired, 'note')
  const l = V.lengthBetween('Findings', note, 20, 1500)
  if (l) return rule('VALIDATION', l, 'note')
  if (status && !FINDINGS_STATUSES.includes(status as CaseStatus)) return rule('VALIDATION', 'Select a valid status.', 'status')
  return null
}

/** Returns the old status when it changed (UC27 9A1: no new status keeps the current one). */
export function applyFindings(inv: Investigation, by: string, note: string, status?: CaseStatus | ''): CaseStatus | null {
  addTimeline(inv, by, `Findings: ${note.trim()}`, false)
  if (status && status !== inv.status) {
    const old = inv.status
    addTimeline(inv, by, `Status changed from ${old} to ${status}.`)
    inv.status = status
    return old
  }
  return null
}

// ---- Linked reports ----

export function checkLinkReport(inv: Investigation, reportId: string, reportExists: boolean): RuleError | null {
  const err = V.reportIdSearch(reportId ?? '')
  if (err) return rule('VALIDATION', err, 'reportId')
  if (!reportExists) return rule('NOT_FOUND', INVESTIGATION_MESSAGES.reportNotFound, 'reportId')
  if (inv.reportIds.includes(reportId.trim())) return rule('DUPLICATE', INVESTIGATION_MESSAGES.alreadyLinked, 'reportId')
  return null
}

export function applyLinkReport(inv: Investigation, by: string, reportId: string) {
  inv.reportIds.push(reportId.trim())
  addTimeline(inv, by, `Report ${reportId.trim()} linked.`)
}

// ---- Severity, indicators, affected users ----

export const checkSeverity = (s: string): RuleError | null => (SEVERITIES.includes(s as Severity) ? null : rule('VALIDATION', 'Select a severity.', 'severity'))

export function applySeverity(inv: Investigation, by: string, severity: Severity) {
  inv.severity = severity
  addTimeline(inv, by, `Severity changed to ${severity}.`)
}

export function checkAddIndicator(inv: Investigation, kind: string, value: string): RuleError | null {
  if (!INDICATOR_KINDS.includes(kind as IndicatorKind)) return rule('VALIDATION', 'Select an indicator type.', 'kind')
  const v = (value ?? '').trim()
  if (!v) return rule('VALIDATION', INVESTIGATION_MESSAGES.indicatorRequired, 'value')
  if (inv.indicators.some((i) => i.kind === kind && i.value.toLowerCase() === v.toLowerCase())) return rule('DUPLICATE', INVESTIGATION_MESSAGES.duplicateIndicator, 'value')
  return null
}

export function applyAddIndicator(inv: Investigation, by: string, kind: IndicatorKind, value: string) {
  inv.indicators.push({ id: uid('i'), kind, value: value.trim() })
  addTimeline(inv, by, `${kind} indicator added.`)
}

/** Returns false when the indicator was not on the case. */
export function applyRemoveIndicator(inv: Investigation, by: string, indicatorId: string): boolean {
  const found = inv.indicators.find((i) => i.id === indicatorId)
  if (!found) return false
  inv.indicators = inv.indicators.filter((i) => i.id !== indicatorId)
  addTimeline(inv, by, `${found.kind} indicator removed.`)
  return true
}

export function checkAddAffected(inv: Investigation, username: string, relation: string, isGeneralUser: boolean): RuleError | null {
  if (!isGeneralUser) return rule('VALIDATION', 'Choose a user.', 'username')
  if (!RELATIONS.includes(relation as Relation)) return rule('VALIDATION', 'Select a relation.', 'relation')
  if (inv.affectedUsers.some((u) => u.username === username && u.relation === relation)) return rule('DUPLICATE', INVESTIGATION_MESSAGES.duplicateUser, 'username')
  return null
}

export function applyAddAffected(inv: Investigation, by: string, username: string, relation: Relation) {
  inv.affectedUsers.push({ username, relation })
  addTimeline(inv, by, `${username} added as ${relation.toLowerCase()}.`)
}

// ---- Remedial training request ----

/** Users who clicked; if none are marked, everyone affected (each once). */
export function remedialTargets(inv: Investigation): string[] {
  const clicked = inv.affectedUsers.filter((u) => u.relation === 'Clicked').map((u) => u.username)
  return [...new Set(clicked.length ? clicked : inv.affectedUsers.map((u) => u.username))]
}

export const remedialNotice = (users: string[], caseId: string) => `Remedial training requested for ${users.join(', ')} (case ${caseId}).`
export const remedialLink = (users: string[]) => `/training/remedial?users=${users.join(',')}`

export function applyRemedialRequested(inv: Investigation, by: string, users: string[]) {
  addTimeline(inv, by, `Remedial training requested for ${users.join(', ')}.`)
}

// ---- Close ----

export const CLOSE_NOTICE = 'The investigation into a report you submitted is complete. Thank you for using Phishguard.'

export function checkResolution(resolution: string): RuleError | null {
  const err = V.lengthBetween('Resolution summary', resolution ?? '', 50, 1500)
  return err ? rule('VALIDATION', err, 'resolution') : null
}

export function applyClose(inv: Investigation, by: string, resolution: string) {
  inv.status = 'Closed'
  inv.resolution = resolution.trim()
  addTimeline(inv, by, `Investigation closed. ${inv.resolution}`)
}

/** Linked reports that closing resolves (not already Resolved in any form). */
export const reportsToResolve = (inv: Investigation, reports: Report[]) => reports.filter((r) => inv.reportIds.includes(r.id) && !r.status.startsWith('Resolved'))
