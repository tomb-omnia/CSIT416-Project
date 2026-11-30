// Small helpers for the per-table role filters used by GET /api/state.

import type { Role } from '../../src/store/types'
import type { Viewer } from './define'

export const hasRole = (viewer: Viewer, ...roles: Role[]) => !!viewer && roles.includes(viewer.role)
export const isStaff = (viewer: Viewer) => hasRole(viewer, 'trainer', 'officer', 'admin')

/** Everything for the listed roles, only the viewer's own rows for everyone else. */
export function ownOr<T>(items: T[], viewer: Viewer, owner: (t: T) => string, ...seeAll: Role[]): T[] {
  if (!viewer) return []
  if (seeAll.includes(viewer.role) || viewer.role === 'admin') return items
  return items.filter((t) => owner(t) === viewer.username)
}

/** Everything for logged-in viewers of the listed roles (admin always), nothing otherwise. */
export function rolesOnly<T>(items: T[], viewer: Viewer, ...roles: Role[]): T[] {
  return hasRole(viewer, 'admin', ...roles) ? items : []
}

/** Everything for any logged-in viewer. */
export const anyUser = <T>(items: T[], viewer: Viewer): T[] => (viewer ? items : [])
