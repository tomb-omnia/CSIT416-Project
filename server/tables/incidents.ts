// Tables for reported emails, phone/text incidents, purge mailboxes, and investigations
// (Phase 0 reference area + agent C area).

import type { Report } from '../../src/store/types'
import { emailReportDupKey, incidentDupKey } from '../../src/lib/dedupe'
import { defineTable, mapRow, type Col } from './define'
import { ownOr, rolesOnly } from './visibility'

const common: Record<string, Col> = {
  kind: { kind: 'text' },
  id: { kind: 'text' },
  reporter: { kind: 'text' },
  submittedAt: { kind: 'text' },
  status: { kind: 'text' },
  notes: { kind: 'text', opt: true },
}
const emailCols: Record<string, Col> = {
  sender: { kind: 'text' },
  subject: { kind: 'text' },
  content: { kind: 'text' },
  scan: { kind: 'text' },
  classifiedBy: { kind: 'text', opt: true },
  classifiedAt: { kind: 'text', opt: true },
  conflict: { kind: 'bool', opt: true },
  phishingTestId: { kind: 'text', opt: true },
}
const incidentCols: Record<string, Col> = {
  incidentType: { kind: 'text' },
  phone: { kind: 'text' }, // string | null, kept as null
  occurredAt: { kind: 'text' },
  description: { kind: 'text' },
  reviewer: { kind: 'text', opt: true },
  reviewStartedAt: { kind: 'text', opt: true },
  classification: { kind: 'text', opt: true },
  lockedByOther: { kind: 'text', opt: true },
  evidence: { kind: 'text', opt: true },
}

/** Duplicate key stored in reports.dedupe_key (UNIQUE per kind). */
export const reportDedupeKey = (r: Report) =>
  r.kind === 'email' ? emailReportDupKey(r.reporter, r.sender, r.subject) : incidentDupKey(r.reporter, r.incidentType, r.phone, r.occurredAt, r.description)

export const reportsTable = defineTable({
  collection: 'reports',
  table: 'reports',
  order: 'append',
  cols: { ...common, ...emailCols, ...incidentCols },
  computed: { dedupe_key: reportDedupeKey },
  fromRow: (row) => {
    const kindCols = row.kind === 'email' ? emailCols : incidentCols
    return { ...mapRow(common, row), ...mapRow(kindCols, row) } as unknown as Report
  },
  visible: (items, viewer) => ownOr(items, viewer, (r) => r.reporter, 'officer'),
})

export const mailboxTable = defineTable({
  collection: 'mailbox',
  table: 'mailbox',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    sender: { kind: 'text' },
    subject: { kind: 'text' },
    receivedAt: { kind: 'text' },
    inboxes: { kind: 'int' },
    recipients: { kind: 'json' },
    purged: { kind: 'bool' },
  },
  visible: (items, viewer) => rolesOnly(items, viewer, 'officer'),
})

export const investigationsTable = defineTable({
  collection: 'investigations',
  table: 'investigations',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    title: { kind: 'text' },
    severity: { kind: 'text' },
    description: { kind: 'text' },
    status: { kind: 'text' },
    reportIds: { kind: 'json' },
    indicators: { kind: 'json' },
    affectedUsers: { kind: 'json' },
    timeline: { kind: 'json' },
    assignedTo: { kind: 'text' },
    openedAt: { kind: 'text' },
    resolution: { kind: 'text', opt: true },
  },
  visible: (items, viewer) => rolesOnly(items, viewer, 'officer'),
})

export const inboxTable = defineTable({
  collection: 'inbox',
  table: 'inbox_messages',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    recipient: { kind: 'text' },
    sender: { kind: 'text' },
    fromName: { kind: 'text' },
    subject: { kind: 'text' },
    body: { kind: 'text' },
    receivedAt: { kind: 'text' },
    read: { kind: 'bool' },
    kind: { kind: 'text' },
    phishingTestId: { kind: 'text', opt: true },
    resetToken: { kind: 'text', opt: true },
    mailboxId: { kind: 'text', opt: true },
    purged: { kind: 'bool' },
    reportedId: { kind: 'text', opt: true },
  },
  visible: (items, viewer) => (viewer ? items.filter((m) => m.recipient === viewer.username && !m.purged) : []),
})
