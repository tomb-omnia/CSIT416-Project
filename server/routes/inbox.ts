// DB-backed User Inbox routes: read tracking, simulated phishing test click/report tracking,
// and real UC15 report creation from an inbox email.

import { Hono } from 'hono'
import { EMAIL_MESSAGES } from '../../src/api/contracts/email'
import type {
  ClickInboxLinkArgs,
  ClickInboxLinkResult,
  MarkInboxReadArgs,
  ReportInboxEmailArgs,
  ReportInboxEmailResult,
} from '../../src/api/contracts/inbox'
import { nowIso } from '../../src/lib/dates'
import { emailReportDupKey } from '../../src/lib/dedupe'
import { mailboxEntryForReport } from '../../src/lib/purge'
import { emailReportScan } from '../../src/store/mockRules'
import type { TestResult } from '../../src/store/types'
import { requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { duplicate, notFound } from '../lib/errors'
import { logActivity, newReportId, notify, usernamesWithRole } from '../lib/effects'
import { body } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { blocklistTable, inboxTable, mailboxTable, reportsTable, testsTable } from '../tables'

function updatePhishingTestResult(
  db: DB,
  testId: string,
  username: string,
  patch: Partial<Pick<TestResult, 'opened' | 'clicked' | 'reported'>>,
) {
  const test = loadItems(db, testsTable, 'id = ?', testId)[0]
  if (!test || test.status !== 'Sent') return
  const results = [...test.results]
  const idx = results.findIndex((r) => r.username === username)
  if (idx >= 0) {
    const cur = results[idx]
    results[idx] = {
      ...cur,
      opened: cur.opened || !!patch.opened,
      clicked: cur.clicked || !!patch.clicked,
      reported: cur.reported || !!patch.reported,
    }
  } else {
    results.push({
      username,
      received: true,
      opened: !!patch.opened,
      clicked: !!patch.clicked,
      reported: !!patch.reported,
    })
  }
  db.prepare('UPDATE phishing_tests SET results = ? WHERE id = ?').run(JSON.stringify(results), test.id)
}

export function inboxRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/read', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<MarkInboxReadArgs>(c)
    tx(db, () => {
      const msg = loadItems(db, inboxTable, 'id = ? AND recipient = ? AND purged = 0', a.id ?? '', me.username)[0]
      if (!msg) throw notFound('Message not found.')
      db.prepare('UPDATE inbox_messages SET read = 1 WHERE id = ?').run(msg.id)
      if (msg.kind === 'phishing_test' && msg.phishingTestId) {
        updatePhishingTestResult(db, msg.phishingTestId, me.username, { opened: true })
      }
    })
    return c.json({ ok: true })
  })

  r.post('/click', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<ClickInboxLinkArgs>(c)
    const out = tx(db, (): ClickInboxLinkResult => {
      const msg = loadItems(db, inboxTable, 'id = ? AND recipient = ? AND purged = 0', a.id ?? '', me.username)[0]
      if (!msg) throw notFound('Message not found.')
      db.prepare('UPDATE inbox_messages SET read = 1 WHERE id = ?').run(msg.id)
      if (msg.kind === 'phishing_test' && msg.phishingTestId) {
        updatePhishingTestResult(db, msg.phishingTestId, me.username, { opened: true, clicked: true })
        logActivity(db, me.username, 'Phishing Test Clicked')
        return { testId: msg.phishingTestId }
      }
      if (msg.resetToken) return { resetToken: msg.resetToken, email: me.email }
      return {}
    })
    return c.json<ClickInboxLinkResult>(out)
  })

  r.post('/report', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<ReportInboxEmailArgs>(c)
    const out = tx(db, (): ReportInboxEmailResult => {
      const msg = loadItems(db, inboxTable, 'id = ? AND recipient = ? AND purged = 0', a.id ?? '', me.username)[0]
      if (!msg) throw notFound('Message not found.')
      if (msg.reportedId) throw duplicate(EMAIL_MESSAGES.duplicate)

      if (msg.kind === 'phishing_test' && msg.phishingTestId) {
        updatePhishingTestResult(db, msg.phishingTestId, me.username, { opened: true, reported: true })
        db.prepare("UPDATE inbox_messages SET read = 1, reported_id = 'SIMULATED' WHERE id = ?").run(msg.id)
        logActivity(db, me.username, 'Phishing Test Reported')
        return { simulated: true }
      }

      const key = emailReportDupKey(me.username, msg.sender, msg.subject)
      if (db.prepare("SELECT 1 FROM reports WHERE kind = 'email' AND dedupe_key = ?").get(key)) {
        throw duplicate(EMAIL_MESSAGES.duplicate)
      }
      const id = newReportId(db)
      const submittedAt = nowIso()
      const content = `From: ${msg.fromName} <${msg.sender}>\nSubject: ${msg.subject}\n\n${msg.body}`
      const blocklist = loadItems(db, blocklistTable)
      insertItem(db, reportsTable, {
        kind: 'email',
        id,
        reporter: me.username,
        sender: msg.sender,
        subject: msg.subject,
        content,
        submittedAt,
        status: 'Pending Review',
        scan: emailReportScan(msg.sender, content, blocklist),
      })
      const mail = mailboxEntryForReport(loadItems(db, mailboxTable), { id, sender: msg.sender, subject: msg.subject, submittedAt }, me.email)
      if (mail) insertItem(db, mailboxTable, mail)
      db.prepare('UPDATE inbox_messages SET read = 1, reported_id = ? WHERE id = ?').run(id, msg.id)
      if (a.notify !== false) notify(db, usernamesWithRole(db, 'officer'), `New reported email ${id} is pending review.`, '/security/reports')
      return { simulated: false, reportId: id }
    })
    return c.json<ReportInboxEmailResult>(out)
  })

  return r
}
