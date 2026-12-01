// useApi(): every data-layer action, bound to the current mode. Referentially stable.
//
//   const api = useApi()
//   const { id } = await api.email.submitReport({ sender, subject, content })
//
// Errors are ApiError in both modes (code: VALIDATION | DUPLICATE | CONFLICT | FORBIDDEN |
// NOT_FOUND | NETWORK | SERVER, message: the use case's exact string). Pages catch them and show
// the dialog the use case describes.

import { useMemo } from 'react'
import { useDemo } from '../store/DemoStore'
import type { ActionCtx, ActionDef } from './action'
import { isApiError } from './client'
import { units } from './units'

type Bound<U> = { [K in keyof U]: U[K] extends ActionDef<infer A, infer R> ? (args: A) => Promise<R> : never }
export type Api = { [N in keyof typeof units]: Bound<(typeof units)[N]> }

export function useApi(): Api {
  const { mode, mutate, refresh, getState, getMe } = useDemo()
  return useMemo(() => {
    const ctx: ActionCtx = { me: getMe, getState, mutate }
    const bind = (def: ActionDef<unknown, unknown>) => async (args: unknown) => {
      if (mode !== 'backend') return def.mock(ctx, args)
      try {
        const out = await def.backend(args)
        if (def.refresh !== false) await refresh()
        return out
      } catch (e) {
        // The record changed under us (e.g. already classified): show the current state.
        if (isApiError(e, 'CONFLICT') || isApiError(e, 'NOT_FOUND') || isApiError(e, 'DUPLICATE')) await refresh().catch(() => undefined)
        throw e
      }
    }
    const api: Record<string, Record<string, unknown>> = {}
    for (const [name, unit] of Object.entries(units)) {
      api[name] = {}
      for (const [action, def] of Object.entries(unit as Record<string, ActionDef<unknown, unknown>>)) api[name][action] = bind(def)
    }
    return api as unknown as Api
  }, [mode, mutate, refresh, getState, getMe])
}
