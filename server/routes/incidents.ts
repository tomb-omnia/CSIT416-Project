// UC29 Report Phone/Text Phishing Incident and UC30 Review Incoming Incidents.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import type { BeginIncidentReviewArgs, SubmitIncidentArgs, SubmitIncidentReviewArgs } from '../../src/api/contracts/incidents'
import { INCIDENT_CLASSES, INCIDENT_MESSAGES, incidentError, incidentReviewedNotice, newIncidentNotice, reviewedStatus } from '../../src/lib/incidents'
import { incidentDupKey } from '../../src/lib/dedupe'
import { nowIso } from '../../src/lib/dates'
import * as V from '../../src/lib/validators'
import type { IncidentReport } from '../../src/store/types'
import { requireRole, requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, conflict, duplicate, notFound } from '../lib/errors'
import { newReportId, notify, usernamesWithRole, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { reportsTable } from '../tables'

const loadIncident = (db: DB, id: string) => loadItems(db, reportsTable, "id = ? AND kind = 'incident'", id)[0] as IncidentReport | undefined

export function incidentsRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // UC29: duplicate key (reporter, type, number, minute, description) is UNIQUE in the database.
  r.post('/', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<SubmitIncidentArgs>(c)
    const err = incidentError(a)
    if (err) throw badRequest(err[1], err[0])
    const occurredAt = new Date(a.occurredAt).toISOString()
    const phone = a.phone === null ? null : a.phone.trim()
    const id = tx(db, () => {
      const key = incidentDupKey(me.username, a.incidentType, phone, occurredAt, a.description)
      if (db.prepare("SELECT 1 FROM reports WHERE kind = 'incident' AND dedupe_key = ?").get(key)) throw duplicate(INCIDENT_MESSAGES.duplicate)
      const id = newReportId(db)
      insertItem(db, reportsTable, {
        kind: 'incident', id, reporter: me.username, incidentType: a.incidentType, phone, occurredAt, description: a.description, submittedAt: nowIso(), status: 'Pending Review',
      })
      if (a.notify !== false) notify(db, usernamesWithRole(db, 'officer'), newIncidentNotice(a.incidentType, id), '/security/incidents')
      return id
    })
    return c.json<Created>({ id })
  })

  // UC30: claim the review. The conditional UPDATE makes the "being reviewed by another
  // cybersecurity officer" check atomic; the seeded locked_by_other row always refuses.
  r.post('/begin-review', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<BeginIncidentReviewArgs>(c)
    tx(db, () => {
      if (!loadIncident(db, a.id)) throw notFound(INCIDENT_MESSAGES.unavailable)
      const changed = db
        .prepare(
          `UPDATE reports SET status = 'Under Review', reviewer = ?, review_started_at = COALESCE(CASE WHEN reviewer = ? THEN review_started_at END, ?)
           WHERE id = ? AND kind = 'incident' AND locked_by_other IS NULL
             AND (status = 'Pending Review' OR (status = 'Under Review' AND reviewer = ?))`,
        )
        .run(me.username, me.username, nowIso(), a.id, me.username).changes
      if (!changed) throw conflict(INCIDENT_MESSAGES.locked)
    })
    return c.json({ ok: true })
  })

  // UC30: only the officer holding the review can submit it.
  r.post('/review', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<SubmitIncidentReviewArgs>(c)
    if (!INCIDENT_CLASSES.includes(a.classification)) throw badRequest(INCIDENT_MESSAGES.classRequired, 'cls')
    check(V.reviewNotesUC30(a.notes ?? ''), 'notes')
    tx(db, () => {
      const rep = loadIncident(db, a.id)
      if (!rep) throw notFound(INCIDENT_MESSAGES.unavailable)
      const status = reviewedStatus(a.classification)
      const changed = db
        .prepare("UPDATE reports SET status = ?, classification = ?, notes = ? WHERE id = ? AND kind = 'incident' AND status = 'Under Review' AND reviewer = ?")
        .run(status, a.classification, a.notes, a.id, me.username).changes
      if (!changed) throw conflict(rep.reviewer && rep.reviewer !== me.username ? INCIDENT_MESSAGES.locked : INCIDENT_MESSAGES.notReviewer)
      writeAudit(db, me, 'Incident Reviewed', a.id, { oldValue: rep.status, newValue: `${status} (${a.classification})` })
      if (a.notify !== false) notify(db, rep.reporter, incidentReviewedNotice(a.id, status), '/my-reports')
    })
    return c.json({ ok: true })
  })

  return r
}
