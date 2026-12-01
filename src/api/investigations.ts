// UC27 Investigate Phishing Incident. Case rules live in src/lib/investigations.ts and are shared
// with server/routes/investigations.ts, so both modes write the same timeline entries.

import { defineAction, requireMe, type ActionCtx } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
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
} from './contracts/investigations'
import * as R from '../lib/investigations'
import { nextSeqId } from '../lib/ids'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { DemoState, Investigation, User } from '../store/types'

const fail = (e: R.RuleError | null) => {
  if (e) throw new ApiError(e.code, e.message, e.field)
}

/**
 * Mock helper: check the case is editable, apply the change to a copy outside mutate (ids and
 * timestamps are fixed before the updater runs), then store the copy plus any side effects.
 */
function editCase<T>(ctx: ActionCtx, id: string, change: (inv: Investigation, me: User, s: DemoState) => T, effects?: (d: DemoState, inv: Investigation, me: User, out: T) => void): T {
  const me = requireMe(ctx)
  const s = ctx.getState()
  const found = s.investigations.find((c) => c.id === id)
  fail(R.checkEditable(found))
  const inv = structuredClone(found!)
  const out = change(inv, me, s)
  ctx.mutate((d) => {
    const i = d.investigations.findIndex((c) => c.id === id)
    if (i >= 0) d.investigations[i] = inv
    effects?.(d, inv, me, out)
  })
  return out
}

const post = (path: string) => async (a: unknown) => {
  await apiFetch('POST', `/api/investigations/${path}`, a)
}

export const investigations = {
  open: defineAction<OpenInvestigationArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      fail(R.checkNewCase(a))
      const s = ctx.getState()
      const rep = a.reportId ? s.reports.find((r) => r.id === a.reportId) : undefined
      const id = nextSeqId('CASE', s.investigations.map((c) => c.id), 4)
      const inv = R.newInvestigation(id, a, me.username, rep)
      ctx.mutate((d) => {
        d.investigations.unshift(inv)
        pushAudit(d, me, 'Investigation Opened', id, { newValue: inv.title })
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/investigations', a),
  }),

  addFindings: defineAction<AddFindingsArgs>({
    mock: (ctx, a) => {
      fail(R.checkFindings(a.note, a.status))
      editCase(
        ctx,
        a.id,
        (inv, me) => R.applyFindings(inv, me.username, a.note, a.status),
        (d, inv, me, old) => pushAudit(d, me, 'Investigation Updated', inv.id, old ? { oldValue: old, newValue: inv.status } : {}),
      )
    },
    backend: post('findings'),
  }),

  linkReport: defineAction<LinkReportArgs>({
    mock: (ctx, a) => {
      editCase(ctx, a.id, (inv, me, s) => {
        fail(R.checkLinkReport(inv, a.reportId, s.reports.some((r) => r.id === a.reportId.trim())))
        R.applyLinkReport(inv, me.username, a.reportId)
      })
    },
    backend: post('link-report'),
  }),

  setSeverity: defineAction<SetSeverityArgs>({
    mock: (ctx, a) => {
      fail(R.checkSeverity(a.severity))
      editCase(ctx, a.id, (inv, me) => R.applySeverity(inv, me.username, a.severity))
    },
    backend: post('severity'),
  }),

  addIndicator: defineAction<AddIndicatorArgs>({
    mock: (ctx, a) => {
      editCase(ctx, a.id, (inv, me) => {
        fail(R.checkAddIndicator(inv, a.kind, a.value))
        R.applyAddIndicator(inv, me.username, a.kind, a.value)
      })
    },
    backend: post('indicators'),
  }),

  removeIndicator: defineAction<RemoveIndicatorArgs>({
    mock: (ctx, a) => {
      editCase(ctx, a.id, (inv, me) => {
        if (!R.applyRemoveIndicator(inv, me.username, a.indicatorId)) throw new ApiError('NOT_FOUND', 'This indicator was already removed.')
      })
    },
    backend: post('indicators/remove'),
  }),

  addAffectedUser: defineAction<AddAffectedUserArgs>({
    mock: (ctx, a) => {
      editCase(ctx, a.id, (inv, me, s) => {
        fail(R.checkAddAffected(inv, a.username, a.relation, s.users.some((u) => u.username === a.username && u.role === 'general')))
        R.applyAddAffected(inv, me.username, a.username, a.relation)
      })
    },
    backend: post('affected-users'),
  }),

  requestRemedial: defineAction<RequestRemedialArgs>({
    mock: (ctx, a) => {
      const trainers = ctx.getState().users.filter((u) => u.role === 'trainer').map((u) => u.username)
      editCase(
        ctx,
        a.id,
        (inv, me) => {
          const users = R.remedialTargets(inv)
          if (!users.length) throw new ApiError('VALIDATION', R.INVESTIGATION_MESSAGES.noAffectedUsers)
          R.applyRemedialRequested(inv, me.username, users)
          return users
        },
        (d, inv, _me, users) => {
          // ASSUMPTION: officers cannot assign training (UC22 belongs to the Training Coordinator),
          // so this action sends a request to Training Coordinators with the users prefilled.
          if (a.notify !== false) pushNotification(d, trainers, R.remedialNotice(users, inv.id), R.remedialLink(users))
        },
      )
    },
    backend: post('remedial'),
  }),

  close: defineAction<CloseInvestigationArgs>({
    mock: (ctx, a) => {
      fail(R.checkResolution(a.resolution))
      const oldStatus = ctx.getState().investigations.find((c) => c.id === a.id)?.status
      editCase(
        ctx,
        a.id,
        (inv, me, s) => {
          R.applyClose(inv, me.username, a.resolution)
          return R.reportsToResolve(inv, s.reports)
        },
        (d, inv, me, resolved) => {
          const ids = resolved.map((r) => r.id)
          for (const r of d.reports) if (ids.includes(r.id)) r.status = 'Resolved'
          const reporters = [...new Set(resolved.map((r) => r.reporter))]
          if (a.notify !== false && reporters.length) pushNotification(d, reporters, R.CLOSE_NOTICE, '/my-reports')
          pushAudit(d, me, 'Investigation Closed', inv.id, { oldValue: oldStatus, newValue: 'Closed' })
        },
      )
    },
    backend: post('close'),
  }),
}
