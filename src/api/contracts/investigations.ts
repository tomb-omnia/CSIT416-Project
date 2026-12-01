// Contracts for UC27 Investigate Phishing Incident.

import type { NotifyOption } from './common'
import type { CaseStatus, Severity } from '../../store/types'
import type { IndicatorKind, Relation } from '../../lib/investigations'

export interface OpenInvestigationArgs {
  title: string
  severity: Severity
  description: string
  /** Report the case was opened from (UC19 / UC30 follow-up), if any. */
  reportId?: string
}

export interface AddFindingsArgs {
  id: string
  note: string
  /** Optional new status; empty keeps the current one (UC27 9A1). */
  status?: CaseStatus | ''
}

export interface LinkReportArgs {
  id: string
  reportId: string
}

export interface SetSeverityArgs {
  id: string
  severity: Severity
}

export interface AddIndicatorArgs {
  id: string
  kind: IndicatorKind
  value: string
}

export interface RemoveIndicatorArgs {
  id: string
  indicatorId: string
}

export interface AddAffectedUserArgs {
  id: string
  username: string
  relation: Relation
}

export interface RequestRemedialArgs extends NotifyOption {
  id: string
}

export interface CloseInvestigationArgs extends NotifyOption {
  id: string
  resolution: string
}

export interface CaseRef {
  id: string
}

export { INVESTIGATION_MESSAGES } from '../../lib/investigations'
