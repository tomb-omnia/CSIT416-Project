// GET /api/state: the whole DemoState the viewer is allowed to see (CLAUDE.md Section 3.1).
// Screens keep reading state.x; the server decides what x contains for each role.

import type { DemoState, User } from '../src/store/types'
import { getVersion, type DB } from './db'
import { loadItems, type ArrayCollection, type ItemOf, type Viewer } from './tables/define'
import { loadPolicies, TABLES, usersTable } from './tables'

export interface Snapshot {
  state: DemoState
  /** The caller's own full record, or null when not logged in. */
  me: User | null
  /** Increases with every write; the client ignores snapshots older than the last one it applied. */
  version: number
}

/** Every collection unfiltered (tests, and admin view). */
export function loadState(db: DB): DemoState {
  const state = { policies: loadPolicies(db) } as DemoState
  for (const def of TABLES) (state as unknown as Record<string, unknown>)[def.collection] = loadItems(db, def)
  return state
}

export function buildSnapshot(db: DB, viewer: Viewer): Snapshot {
  const full = loadState(db)
  const state = { policies: full.policies } as DemoState
  for (const def of TABLES) {
    const items = full[def.collection] as ItemOf<ArrayCollection>[]
    const visible = def.visible ? def.visible(items, viewer) : viewer?.role === 'admin' ? items : []
    ;(state as unknown as Record<string, unknown>)[def.collection] = visible
  }
  const me = viewer ? (loadItems(db, usersTable, 'username = ?', viewer.username)[0] ?? null) : null
  return { state, me, version: getVersion(db) }
}
