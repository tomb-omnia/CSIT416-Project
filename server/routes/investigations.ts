// UC27 Investigate Phishing Incident. Case rules are shared with the mock layer
// (src/lib/investigations.ts); each route loads the case, applies the rule, and writes it back.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import type {
  AddAffectedUserArgs,
  AddFindingsArgs,
  AddIndicatorArgs,
  CloseInvestigationArgs,
  LinkReportArgs,
  OpenInvestigationArgs,
  RemoveIndicatorArgs,
  RequestRemedialArgs,
  SetSeverityArgs,
} from '../../src/api/contracts/investigations'
import * as R from '../../src/lib/investigations'
import type { Investigation, User } from '../../src/store/types'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { ApiError, notFound } from '../lib/errors'
import { nextId, notify, usernamesWithRole, writeAudit } from '../lib/effects'
import { body } from '../lib/http'
import { insertItem, loadItems, updateItem } from '../tables/define'
import { investigationsTable, reportsTable } from '../tables'

const STATUS = { VALIDATION: 400, DUPLICATE: 409, CONFLICT: 409, NOT_FOUND: 404 } as const

/** Throw a shared rule failure as the API error with the same code and message. */
function fail(e: R.RuleError | null) {
  if (e) throw new ApiError(STATUS[e.code], e.code, e.message, e.field)
}

const loadCase = (db: DB, id: string) => loadItems(db, investigationsTable, 'id = ?', id)[0]

/** Save every field a case action can change. */
function saveCase(db: DB, inv: Investigation) {
  updateItem(db, investigationsTable, 'id', inv.id, {
    status: inv.status,
    severity: inv.severity,
    resolution: inv.resolution,
    reportIds: inv.reportIds,
    indicators: inv.indicators,
    affectedUsers: inv.affectedUsers,
    timeline: inv.timeline,
  })
}

/** Load an open case, run change(), save it, all inside one transaction. */
function editCase<T>(db: DB, id: string, change: (inv: Investigation) => T): T {
  return tx(db, () => {
    const inv = loadCase(db, id)
    fail(R.checkEditable(inv))
    const out = change(inv)
    saveCase(db, inv)
    return out
  })
}

export function investigationsRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  const officer = (viewer: User | null) => requireRole(viewer, 'officer')

  r.post('/', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<OpenInvestigationArgs>(c)
    fail(R.checkNewCase(a))
    const id = tx(db, () => {
      const rep = a.reportId ? loadItems(db, reportsTable, 'id = ?', a.reportId)[0] : undefined
      const id = nextId(db, 'investigations', 'id', 'CASE', 4)
      const inv = R.newInvestigation(id, a, me.username, rep)
      insertItem(db, investigationsTable, inv)
      writeAudit(db, me, 'Investigation Opened', id, { newValue: inv.title })
      return id
    })
    return c.json<Created>({ id })
  })

  r.post('/findings', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<AddFindingsArgs>(c)
    fail(R.checkFindings(a.note, a.status))
    editCase(db, a.id, (inv) => {
      const old = R.applyFindings(inv, me.username, a.note, a.status)
      writeAudit(db, me, 'Investigation Updated', inv.id, old ? { oldValue: old, newValue: inv.status } : {})
    })
    return c.json({ ok: true })
  })

  r.post('/link-report', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<LinkReportArgs>(c)
    editCase(db, a.id, (inv) => {
      const exists = !!db.prepare('SELECT 1 FROM reports WHERE id = ?').get((a.reportId ?? '').trim())
      fail(R.checkLinkReport(inv, a.reportId ?? '', exists))
      R.applyLinkReport(inv, me.username, a.reportId)
    })
    return c.json({ ok: true })
  })

  r.post('/severity', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<SetSeverityArgs>(c)
    fail(R.checkSeverity(a.severity))
    editCase(db, a.id, (inv) => R.applySeverity(inv, me.username, a.severity))
    return c.json({ ok: true })
  })

  r.post('/indicators', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<AddIndicatorArgs>(c)
    editCase(db, a.id, (inv) => {
      fail(R.checkAddIndicator(inv, a.kind, a.value))
      R.applyAddIndicator(inv, me.username, a.kind, a.value)
    })
    return c.json({ ok: true })
  })

  r.post('/indicators/remove', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<RemoveIndicatorArgs>(c)
    editCase(db, a.id, (inv) => {
      if (!R.applyRemoveIndicator(inv, me.username, a.indicatorId)) throw notFound('This indicator was already removed.')
    })
    return c.json({ ok: true })
  })

  r.post('/affected-users', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<AddAffectedUserArgs>(c)
    editCase(db, a.id, (inv) => {
      const general = !!db.prepare("SELECT 1 FROM users WHERE username = ? AND role = 'general'").get(a.username ?? '')
      fail(R.checkAddAffected(inv, a.username, a.relation, general))
      R.applyAddAffected(inv, me.username, a.username, a.relation)
    })
    return c.json({ ok: true })
  })

  r.post('/remedial', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<RequestRemedialArgs>(c)
    editCase(db, a.id, (inv) => {
      const users = R.remedialTargets(inv)
      if (!users.length) fail({ code: 'VALIDATION', message: R.INVESTIGATION_MESSAGES.noAffectedUsers })
      R.applyRemedialRequested(inv, me.username, users)
      // ASSUMPTION: officers cannot assign training (UC22 belongs to the Training Coordinator),
      // so this sends a request to Training Coordinators with the users prefilled.
      if (a.notify !== false) notify(db, usernamesWithRole(db, 'trainer'), R.remedialNotice(users, inv.id), R.remedialLink(users))
    })
    return c.json({ ok: true })
  })

  r.post('/close', async (c) => {
    const me = officer(c.var.viewer)
    const a = await body<CloseInvestigationArgs>(c)
    fail(R.checkResolution(a.resolution))
    editCase(db, a.id, (inv) => {
      const oldStatus = inv.status
      R.applyClose(inv, me.username, a.resolution)
      const resolved = R.reportsToResolve(inv, loadItems(db, reportsTable))
      const st = db.prepare("UPDATE reports SET status = 'Resolved' WHERE id = ? AND status NOT LIKE 'Resolved%'")
      for (const rep of resolved) st.run(rep.id)
      const reporters = [...new Set(resolved.map((rep) => rep.reporter))]
      if (a.notify !== false && reporters.length) notify(db, reporters, R.CLOSE_NOTICE, '/my-reports')
      writeAudit(db, me, 'Investigation Closed', inv.id, { oldValue: oldStatus, newValue: 'Closed' })
    })
    return c.json({ ok: true })
  })

  return r
}
