// UC29 Report Phone/Text Phishing Incident and UC30 Review Incoming Incidents.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
import type { BeginIncidentReviewArgs, SubmitIncidentArgs, SubmitIncidentReviewArgs } from './contracts/incidents'
import { INCIDENT_CLASSES, INCIDENT_MESSAGES, incidentError, incidentReviewedNotice, newIncidentNotice, reviewedStatus } from '../lib/incidents'
import { incidentDupKey } from '../lib/dedupe'
import { reportId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import * as V from '../lib/validators'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { IncidentReport } from '../store/types'

const findIncident = (reports: { id: string; kind: string }[], id: string) => reports.find((r): r is IncidentReport => r.kind === 'incident' && r.id === id) as IncidentReport | undefined

export const incidents = {
  submit: defineAction<SubmitIncidentArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = incidentError(a)
      if (err) throw new ApiError('VALIDATION', err[1], err[0])
      const s = ctx.getState()
      const key = incidentDupKey(me.username, a.incidentType, a.phone, a.occurredAt, a.description)
      if (s.reports.some((r) => r.kind === 'incident' && incidentDupKey(r.reporter, r.incidentType, r.phone, r.occurredAt, r.description) === key))
        throw new ApiError('DUPLICATE', INCIDENT_MESSAGES.duplicate)
      const id = reportId(s.reports.map((r) => r.id))
      const report: IncidentReport = {
        kind: 'incident', id, reporter: me.username, incidentType: a.incidentType, phone: a.phone, occurredAt: a.occurredAt, description: a.description, submittedAt: nowIso(), status: 'Pending Review',
      }
      const officers = s.users.filter((u) => u.role === 'officer').map((u) => u.username)
      ctx.mutate((d) => {
        d.reports.push(report)
        if (a.notify !== false) pushNotification(d, officers, newIncidentNotice(a.incidentType, id), '/security/incidents')
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/incidents', a),
  }),

  /** UC30 7A1: fails with CONFLICT when another officer holds the review. */
  beginReview: defineAction<BeginIncidentReviewArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const r = findIncident(ctx.getState().reports, a.id)
      if (!r) throw new ApiError('NOT_FOUND', INCIDENT_MESSAGES.unavailable)
      const free = !r.lockedByOther && (r.status === 'Pending Review' || (r.status === 'Under Review' && r.reviewer === me.username))
      if (!free) throw new ApiError('CONFLICT', INCIDENT_MESSAGES.locked)
      const at = nowIso()
      ctx.mutate((d) => {
        const x = findIncident(d.reports, a.id)
        if (x) Object.assign(x, { status: 'Under Review', reviewer: me.username, reviewStartedAt: x.reviewer === me.username && x.reviewStartedAt ? x.reviewStartedAt : at })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/incidents/begin-review', a)
    },
  }),

  submitReview: defineAction<SubmitIncidentReviewArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!INCIDENT_CLASSES.includes(a.classification)) throw new ApiError('VALIDATION', INCIDENT_MESSAGES.classRequired, 'cls')
      const nErr = V.reviewNotesUC30(a.notes)
      if (nErr) throw new ApiError('VALIDATION', nErr, 'notes')
      const r = findIncident(ctx.getState().reports, a.id)
      if (!r) throw new ApiError('NOT_FOUND', INCIDENT_MESSAGES.unavailable)
      if (r.status !== 'Under Review' || r.reviewer !== me.username) throw new ApiError('CONFLICT', r.reviewer && r.reviewer !== me.username ? INCIDENT_MESSAGES.locked : INCIDENT_MESSAGES.notReviewer)
      const status = reviewedStatus(a.classification)
      ctx.mutate((d) => {
        const x = findIncident(d.reports, a.id)
        if (x) Object.assign(x, { status, classification: a.classification, notes: a.notes })
        pushAudit(d, me, 'Incident Reviewed', a.id, { oldValue: r.status, newValue: `${status} (${a.classification})` })
        if (a.notify !== false) pushNotification(d, r.reporter, incidentReviewedNotice(a.id, status), '/my-reports')
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/incidents/review', a)
    },
  }),
}
