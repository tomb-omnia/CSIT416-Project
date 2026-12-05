// UC15 Report Suspicious Email, UC19 Classify Reported Emails, UC20 Manage Domain Blocklist.
// This is the reference area: every other router follows the same pattern
// (role check -> validators -> pre-check inside tx -> conditional update -> audit/notify).

import { Hono } from 'hono'
import { EMAIL_MESSAGES, type BlockDomainArgs, type ClassifyEmailArgs, type OpenForClassifyArgs, type SubmitEmailReportArgs, type UnblockDomainArgs } from '../../src/api/contracts/email'
import type { Created } from '../../src/api/contracts/common'
import * as V from '../../src/lib/validators'
import { emailReportDupKey } from '../../src/lib/dedupe'
import { mailboxEntryForReport } from '../../src/lib/purge'
import { nowIso } from '../../src/lib/dates'
import { emailReportScan } from '../../src/store/mockRules'
import { requireRole, requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { conflict, duplicate, notFound } from '../lib/errors'
import { newReportId, notify, usernamesWithRole, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { blocklistTable, mailboxTable, reportsTable } from '../tables'

/** Seeded UC19 3A1 alternate: the fictional officer who "already classified" the report. */
const OTHER_OFFICER = 'sbello'

export function emailRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // UC15: submit a report. Duplicate key is enforced by UNIQUE(kind, dedupe_key).
  r.post('/reports', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<SubmitEmailReportArgs>(c)
    check(V.senderEmail(a.sender ?? ''), 'sender')
    check(V.subjectLine(a.subject ?? ''), 'subject')
    check(V.emailContent(a.content ?? ''), 'content')
    const id = tx(db, () => {
      const key = emailReportDupKey(me.username, a.sender, a.subject)
      if (db.prepare("SELECT 1 FROM reports WHERE kind = 'email' AND dedupe_key = ?").get(key)) throw duplicate(EMAIL_MESSAGES.duplicate)
      const id = newReportId(db)
      const blocklist = loadItems(db, blocklistTable)
      const sender = a.sender.trim()
      const submittedAt = nowIso()
      insertItem(db, reportsTable, {
        kind: 'email',
        id,
        reporter: me.username,
        sender,
        subject: a.subject,
        content: a.content,
        submittedAt,
        status: 'Pending Review',
        scan: emailReportScan(a.sender, a.content, blocklist),
      })
      const mail = mailboxEntryForReport(loadItems(db, mailboxTable), { id, sender, subject: a.subject, submittedAt }, me.email)
      if (mail) insertItem(db, mailboxTable, mail)
      if (a.notify !== false) notify(db, usernamesWithRole(db, 'officer'), `New reported email ${id} is pending review.`, '/security/reports')
      return id
    })
    return c.json<Created>({ id })
  })

  // UC19 3A1: opening a seeded conflict report shows that another officer classified it first.
  r.post('/reports/open', async (c) => {
    requireRole(c.var.viewer, 'officer')
    const a = await body<OpenForClassifyArgs>(c)
    // Commit the other officer's classification first, then report the conflict (throwing
    // inside tx() would roll it back).
    const changed = tx(db, () =>
      db
        .prepare("UPDATE reports SET status = 'Classified - Phishing', classified_by = ?, classified_at = ?, conflict = 0 WHERE id = ? AND kind = 'email' AND conflict = 1")
        .run(OTHER_OFFICER, nowIso(), a.id).changes,
    )
    if (changed) throw conflict(EMAIL_MESSAGES.alreadyClassified)
    return c.json({ ok: true })
  })

  // UC19: classify. The conditional UPDATE makes the "already classified" check atomic, so two
  // officers in two tabs get a real conflict.
  r.post('/reports/classify', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<ClassifyEmailArgs>(c)
    if (!['Phishing', 'Spam', 'Legitimate'].includes(a.classification)) check('Please select a classification.', 'classification')
    check(V.classificationNotes(a.notes ?? ''), 'notes')
    tx(db, () => {
      const report = loadItems(db, reportsTable, "id = ? AND kind = 'email'", a.id)[0]
      if (!report) throw notFound('Unable to load report details. Please try again later.')
      const status = `Classified - ${a.classification}`
      const changed = db
        .prepare("UPDATE reports SET status = ?, classified_by = ?, classified_at = ?, notes = ? WHERE id = ? AND status = 'Pending Review' AND COALESCE(conflict, 0) = 0")
        .run(status, me.username, nowIso(), a.notes ?? '', a.id).changes
      if (!changed) throw conflict(EMAIL_MESSAGES.alreadyClassified)
      writeAudit(db, me, 'Report Classified', a.id, { oldValue: 'Pending Review', newValue: status })
      if (a.notify !== false) notify(db, report.reporter, `Your report (${a.id}) has been reviewed and classified as ${a.classification}. Thank you for using Phishguard.`, '/my-reports')
    })
    return c.json({ ok: true })
  })

  // UC20: add a domain. UNIQUE (NOCASE) on blocklist.domain is the backstop.
  r.post('/blocklist', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<BlockDomainArgs>(c)
    const domain = (a.domain ?? '').trim().toLowerCase()
    const reason = (a.reason ?? '').trim()
    tx(db, () => {
      const list = loadItems(db, blocklistTable).map((b) => b.domain.toLowerCase())
      const err = V.blockDomain(a.domain ?? '', list)
      if (err && list.includes(domain)) throw duplicate(err, 'domain')
      check(err, 'domain')
      check(V.blockReason(a.reason ?? ''), 'reason')
      insertItem(db, blocklistTable, { domain, reason, blockedAt: nowIso(), blockedBy: me.username })
      writeAudit(db, me, 'Domain Blocked', domain, { newValue: reason })
    })
    return c.json({ ok: true })
  })

  r.post('/blocklist/remove', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<UnblockDomainArgs>(c)
    tx(db, () => {
      const changed = db.prepare('DELETE FROM blocklist WHERE domain = ?').run(a.domain).changes
      if (!changed) throw notFound('No domains found')
      writeAudit(db, me, 'Domain Unblocked', a.domain, { oldValue: 'Blocked', newValue: 'Removed' })
    })
    return c.json({ ok: true })
  })

  return r
}
