// Contracts for training: UC8 modules, UC9 / UC22 / UC23 assignments, UC10 deadlines, UC11 question
// bank, UC12 module player, UC13 inbox simulation, UC14 compliance reports, UC33 certificates.

import type { ModuleKind, ModuleSection } from '../../store/types'
import type { SimAnswer } from '../../lib/grading'
import type { NotifyOption } from './common'

export interface CreateModuleArgs {
  title: string
  description: string
  kind: ModuleKind
  estMinutes: number
  certifiable: boolean
  sections: ModuleSection[]
}

/** standard = UC9 (deadline required), remedial = UC22, awareness = UC23 (module kind must match). */
export type AssignmentFlow = 'standard' | 'remedial' | 'awareness'

export interface AssignTrainingArgs extends NotifyOption {
  flow: AssignmentFlow
  moduleId: string
  usernames: string[]
  /** ISO timestamp, or null when optional (UC22 / UC23). */
  deadline: string | null
}
export interface AssignTrainingResult {
  /** Users who actually received the assignment (inactive and already-assigned users are skipped). */
  assigned: string[]
}

export interface UpdateDeadlineArgs extends NotifyOption {
  assignmentId: string
  deadline: string
}

export interface SaveQuestionArgs {
  /** Omit to add a new question. */
  id?: string
  text: string
  topic: string
  choices: string[]
  correct: number
}
export interface DeleteQuestionArgs {
  id: string
}

export interface AssignmentRef {
  assignmentId: string
}
export interface SaveProgressArgs extends AssignmentRef {
  sectionsDone: number
}

export interface SubmitInboxSimArgs {
  answers: Record<string, SimAnswer>
}
export interface InboxSimResult {
  id: string
  score: number
}

export interface GenerateComplianceArgs {
  type: string
}

export interface IssueCertificateArgs {
  moduleId: string
}

/** Exact UC strings returned by the server and thrown by the mock layer. */
export const TRAINING_MESSAGES = {
  moduleNotFound: 'Module Not Found',
  moduleUnavailable: 'Training Module Unavailable. Please Select Another Module',
  invalidDeadline: 'Invalid Deadline. Please Select a Future Date',
  deadlineRequired: 'Completion Deadline Required',
  notEligible: 'User Not Eligible for This Training',
  noUsers: 'At Least One User Must Be Selected',
  assignmentNotFound: 'Training Assignment Not Found',
  notYourAssignment: 'Access Denied',
  alreadyCompleted: 'This training module has already been completed.',
  trainingIncomplete: 'Training Incomplete',
  simIncomplete: 'Simulation Incomplete',
  noEmails: 'No Emails Available',
  invalidReportType: 'Invalid Report Type',
  certUnauthorized: 'Unauthorized Certificate Request. Training Record Does Not Match Your Account.',
  certIncomplete: 'Training Module Incomplete. Please Complete All Required Sections Before Generating a Certificate.',
  certUnavailable: 'Certificate Unavailable. This Training Module Does Not Offer Certification.',
  certAlreadyIssued: 'Certificate Already Issued. Please Access Your Existing Certificate Under My Certificates.',
  questionNotFound: 'Question Not Found',
} as const

/** UC14 report types (ComplianceReportPage). */
export const COMPLIANCE_REPORT_TYPES = ['Training Completion', 'Overdue Assignments', 'Assessment Scores', 'Full Compliance Summary'] as const
