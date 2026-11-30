// defineAction: one data-layer operation with a mock implementation (in-memory store) and a
// backend implementation (fetch), behind the same signature (CLAUDE.md Section 3.1).
//
// Mock rules: compute ids, timestamps, and pre-checks BEFORE calling mutate, from ctx.getState()
// (the mutate updater can run later, and twice under StrictMode). Throw ApiError with the same
// code and message the server would return.

import type { DemoState, User } from '../store/types'

export interface ActionCtx {
  /** The logged-in user (mock mode). */
  me: () => User | null
  /** Latest state, not a render-time snapshot. */
  getState: () => DemoState
  mutate: (fn: (draft: DemoState) => void) => void
}

export interface ActionDef<A, R> {
  mock: (ctx: ActionCtx, args: A) => R | Promise<R>
  backend: (args: A) => Promise<R>
  /** Re-fetch GET /api/state after a backend call (default true). */
  refresh?: boolean
}

export const defineAction = <A = void, R = void>(def: ActionDef<A, R>) => def

/** Mock-mode guard for actions that need a logged-in user. */
export function requireMe(ctx: ActionCtx): User {
  const me = ctx.me()
  if (!me) throw new Error('Not logged in')
  return me
}
