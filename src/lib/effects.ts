// Builders for the side-effect records every flow writes: audit entries (UC5), activity log
// entries (UC35), and in-app notifications. Shared by the mock data layer (draftHelpers.ts) and
// the local backend (server/lib/effects.ts) so both modes store identical shapes.

import type { ActivityLog, AuditEntry, Notification, Role } from '../store/types'

/** Simulated client address recorded on audit and activity rows (no real networking). */
export const DEMO_IP = '10.0.4.27'

export interface Actor {
  username: string
  role: Role
}

export interface AuditExtra {
  oldValue?: string
  newValue?: string
  result?: 'Success' | 'Failure'
}

export function makeAuditEntry(id: string, time: string, actor: Actor | null, eventType: string, target: string, extra: AuditExtra = {}): AuditEntry {
  return {
    id,
    time,
    eventType,
    actor: actor?.username ?? 'system',
    actorRole: actor?.role ?? 'general',
    ip: DEMO_IP,
    target,
    result: extra.result ?? 'Success',
    oldValue: extra.oldValue,
    newValue: extra.newValue,
    flagged: false,
  }
}

export function makeNotification(id: string, at: string, to: string, text: string, link?: string): Notification {
  return { id, to, text, at, read: false, link }
}

export function makeActivity(id: string, time: string, username: string, type: string, status: 'Success' | 'Failure' = 'Success'): ActivityLog {
  return { id, username, type, time, status, ip: DEMO_IP }
}
