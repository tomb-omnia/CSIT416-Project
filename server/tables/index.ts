// Registry of every collection table. seed.ts and snapshot.ts loop over this list; it must cover
// every array collection in DemoState (checked by the snapshot round-trip test).

import type { TableDef } from './define'
import { activityTable, auditTable, groupsTable, notificationsTable, templatesTable, testsTable, usersTable } from './admin'
import { assignmentsTable, certificatesTable, checkupsTable, complianceReportsTable, modulesTable, questionsTable, simEmailsTable, simResultsTable } from './training'
import { inboxTable, investigationsTable, mailboxTable, reportsTable } from './incidents'
import { advisoriesTable, articlesTable, blocklistTable, bulletinsTable, scansTable, verificationsTable } from './content'

export * from './admin'
export * from './training'
export * from './incidents'
export * from './content'

// Order matters for foreign keys: templates before tests, modules before assignments/certificates,
// articles before ratings, advisories before acks.
export const TABLES: TableDef[] = [
  usersTable,
  auditTable,
  activityTable,
  groupsTable,
  notificationsTable,
  templatesTable,
  testsTable,
  questionsTable,
  modulesTable,
  assignmentsTable,
  certificatesTable,
  simEmailsTable,
  simResultsTable,
  complianceReportsTable,
  checkupsTable,
  reportsTable,
  mailboxTable,
  inboxTable,
  investigationsTable,
  articlesTable,
  bulletinsTable,
  advisoriesTable,
  scansTable,
  verificationsTable,
  blocklistTable,
] as unknown as TableDef[]
