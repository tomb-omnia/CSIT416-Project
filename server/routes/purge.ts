// UC18 Purge Malicious Emails (simulated organizational mailboxes from the seed).

import { Hono } from 'hono'
import type { PurgeEmailsArgs, PurgeResult } from '../../src/api/contracts/purge'
import { PURGE_MESSAGES, PURGE_NOTICE, PURGED_STATUS, planPurge, purgeAuditValue } from '../../src/lib/purge'
import * as V from '../../src/lib/validators'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, conflict } from '../lib/errors'
import { notify, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { loadItems } from '../tables/define'
import { mailboxTable, reportsTable } from '../tables'

export function purgeRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<PurgeEmailsArgs>(c)
    const ids = Array.isArray(a.ids) ? a.ids : []
    if (!ids.length) throw badRequest(PURGE_MESSAGES.selectOne, 'ids')
    check(V.purgeReason(a.reason ?? ''), 'reason')
    const failed = (a.failedIds ?? []).filter((id) => ids.includes(id))
    const result = tx(db, () => {
      const plan = planPurge(loadItems(db, mailboxTable), loadItems(db, reportsTable), ids.filter((id) => !failed.includes(id)))
      // Another officer purged the same emails after this search ran.
      if (!plan.purged.length && !failed.length) throw conflict(PURGE_MESSAGES.alreadyPurged)
      const markPurged = db.prepare('UPDATE mailbox SET purged = 1 WHERE id = ? AND purged = 0')
      const purgeInbox = db.prepare('UPDATE inbox_messages SET purged = 1 WHERE purged = 0 AND (mailbox_id = ? OR (lower(sender) = lower(?) AND lower(subject) = lower(?)))')
      for (const m of plan.purged) {
        markPurged.run(m.id)
        purgeInbox.run(m.id, m.sender, m.subject)
      }
      const resolve = db.prepare('UPDATE reports SET status = ? WHERE id = ?')
      for (const id of plan.resolvedReportIds) resolve.run(PURGED_STATUS, id)
      writeAudit(db, me, 'Email Purged', String(a.criteria ?? 'criteria:'), {
        newValue: purgeAuditValue(plan.purged.length, plan.inboxes, a.reason),
        result: failed.length ? 'Failure' : 'Success',
      })
      if (a.notify !== false && plan.reporters.length) notify(db, plan.reporters, PURGE_NOTICE, '/my-reports')
      return { emails: plan.purged.length, inboxes: plan.inboxes, resolvedReportIds: plan.resolvedReportIds }
    })
    return c.json<PurgeResult>(result)
  })

  return r
}
