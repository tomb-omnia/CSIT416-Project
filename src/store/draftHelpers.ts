// Helpers used inside mutate(draft => ...) by the mock data layer. Kept out of DemoStore.tsx so
// src/api/ can import them without an api <-> store import cycle.

import type { DemoState, User } from './types'
import { makeActivity, makeAuditEntry, makeNotification, type AuditExtra } from '../lib/effects'
import { nextSeqId, uid } from '../lib/ids'
import { nowIso } from '../lib/dates'

export function pushAudit(s: DemoState, actor: Pick<User, 'username' | 'role'> | null, eventType: string, target: string, extra: AuditExtra = {}) {
  const id = nextSeqId('AUD', s.audit.map((a) => a.id))
  s.audit.unshift(makeAuditEntry(id, nowIso(), actor, eventType, target, extra))
}

export function pushNotification(s: DemoState, to: string | string[], text: string, link?: string) {
  const list = Array.isArray(to) ? to : [to]
  for (const t of list) s.notifications.unshift(makeNotification(uid('N'), nowIso(), t, text, link))
}

export function pushActivity(s: DemoState, username: string, type: string, status: 'Success' | 'Failure' = 'Success') {
  const id = nextSeqId('LOG', s.activity.map((a) => a.id))
  s.activity.unshift(makeActivity(id, nowIso(), username, type, status))
}
