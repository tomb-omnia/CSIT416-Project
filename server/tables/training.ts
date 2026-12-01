// Tables for training, certificates, the inbox simulation, and the security checkup (agent B area).

import { defineTable } from './define'
import { anyUser, ownOr, rolesOnly } from './visibility'

export const questionsTable = defineTable({
  collection: 'questions',
  table: 'questions',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    text: { kind: 'text' },
    choices: { kind: 'json' },
    correct: { kind: 'int' },
    topic: { kind: 'text' },
  },
  // The module player (UC12) grades section quizzes in the browser.
  visible: anyUser,
})

export const modulesTable = defineTable({
  collection: 'modules',
  table: 'modules',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    title: { kind: 'text' },
    description: { kind: 'text' },
    kind: { kind: 'text' },
    estMinutes: { kind: 'int' },
    sections: { kind: 'json' },
    certifiable: { kind: 'bool' },
    available: { kind: 'bool' },
    createdBy: { kind: 'text' },
    createdAt: { kind: 'text' },
  },
  visible: anyUser,
})

export const assignmentsTable = defineTable({
  collection: 'assignments',
  table: 'assignments',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    moduleId: { kind: 'text' },
    username: { kind: 'text' },
    assignedAt: { kind: 'text' },
    assignedBy: { kind: 'text' },
    deadline: { kind: 'text' },
    status: { kind: 'text' },
    sectionsDone: { kind: 'int' },
    completedAt: { kind: 'text' },
    score: { kind: 'int' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (a) => a.username, 'trainer', 'officer'),
})

export const certificatesTable = defineTable({
  collection: 'certificates',
  table: 'certificates',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    moduleId: { kind: 'text' },
    assignmentId: { kind: 'text' },
    completionDate: { kind: 'text' },
    issueDate: { kind: 'text' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (c) => c.username, 'trainer'),
})

export const simEmailsTable = defineTable({
  collection: 'simEmails',
  table: 'sim_emails',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    fromName: { kind: 'text' },
    from: { kind: 'text', col: 'from_address' },
    subject: { kind: 'text' },
    received: { kind: 'text' },
    body: { kind: 'text' },
    links: { kind: 'json' },
    attachments: { kind: 'json' },
    isPhishing: { kind: 'bool' },
    explanation: { kind: 'text' },
  },
  // ASSUMPTION: the review screen after submitting (UC13) shows the answer key, so it ships to
  // the browser; the server recomputes the stored score from the submitted answers.
  visible: anyUser,
})

export const simResultsTable = defineTable({
  collection: 'simResults',
  table: 'sim_results',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    at: { kind: 'text' },
    score: { kind: 'int' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (r) => r.username, 'trainer'),
})

export const complianceReportsTable = defineTable({
  collection: 'complianceReports',
  table: 'compliance_reports',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    at: { kind: 'text' },
    by: { kind: 'text', col: 'generated_by' },
    type: { kind: 'text' },
  },
  visible: (items, viewer) => rolesOnly(items, viewer, 'trainer'),
})

export const checkupsTable = defineTable({
  collection: 'checkups',
  table: 'checkups',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    at: { kind: 'text' },
    score: { kind: 'int' },
    answers: { kind: 'json' },
    recommendations: { kind: 'json' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (c) => c.username),
})
