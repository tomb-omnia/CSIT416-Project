// Backend client for full mode (CLAUDE.md Section 3.1). Feature screens never call fetch directly;
// they call actions from useApi(), which use this in full mode and the in-memory store in mock mode.

import type { ApiErrorBody, ApiErrorCode } from './contracts/common'

/** Full mode is opt-in: VITE_USE_BACKEND=true in a local .env.local. The Pages build never sets it. */
export const BACKEND_REQUESTED = import.meta.env.VITE_USE_BACKEND === 'true'

/** Same error shape in both modes, so pages handle failures once. */
export class ApiError extends Error {
  code: ApiErrorCode
  field?: string
  status: number
  constructor(code: ApiErrorCode, message: string, field?: string, status = 0) {
    super(message)
    this.code = code
    this.field = field
    this.status = status
  }
}

export const isApiError = (e: unknown, code?: ApiErrorCode): e is ApiError => e instanceof ApiError && (!code || e.code === code)

// Per-tab Bearer session token stored in sessionStorage (see DemoStore.tsx and server/auth.ts).
let apiToken: string | null = null
export function setApiToken(token: string | null) {
  apiToken = token
}

export async function apiFetch<T>(method: 'GET' | 'POST', path: string, body?: unknown, tokenOverride: string | null | undefined = apiToken): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (tokenOverride) headers['Authorization'] = `Bearer ${tokenOverride}`
  let res: Response
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError('NETWORK', 'The PhishGuard server could not be reached.')
  }
  const isJson = res.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await res.json().catch(() => null) : null
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error
    throw new ApiError(err?.code ?? 'SERVER', err?.message ?? `Request failed (${res.status}).`, err?.field, res.status)
  }
  return data as T
}

/**
 * True only if the local server answers /api/health with JSON { ok: true } within ~1 s. A plain
 * res.ok is not enough: `vite preview` answers unknown paths with index.html.
 */
export async function detectBackend(): Promise<boolean> {
  if (!BACKEND_REQUESTED) return false
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 1000)
  try {
    const res = await fetch('/api/health', { signal: ctl.signal, headers: { Accept: 'application/json' } })
    const ok = res.ok && !!res.headers.get('content-type')?.includes('application/json') && (await res.json())?.ok === true
    if (!ok) console.warn('[PhishGuard] VITE_USE_BACKEND is set but the server did not answer /api/health. Running in mock mode.')
    return ok
  } catch {
    console.warn('[PhishGuard] VITE_USE_BACKEND is set but the server is unreachable. Running in mock mode (start it with `npm run dev:full`).')
    return false
  } finally {
    clearTimeout(timer)
  }
}
