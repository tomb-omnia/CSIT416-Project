// DemoStore: one React context holding app state, the per-tab session, SSE live sync, Demo Controls flags, and toasts.
//
// Two modes (CLAUDE.md Section 3.1):
// - mock (default, and the GitHub Pages build): state lives in memory, seeded from seed.ts, and the
//   mock implementations in src/api/ change it with mutate(draft => ...), which works on a clone.
// - backend (VITE_USE_BACKEND=true + local server reachable): state is the role-filtered snapshot from
//   GET /api/state, authenticated per tab with a Bearer token and refreshed automatically via SSE.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createSeed, DEMO_ACCOUNTS } from './seed'
import type { DemoFlags, DemoState, Role, User } from './types'
import { uid } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { pushActivity } from './draftHelpers'
import { apiFetch, ApiError, BACKEND_REQUESTED, detectBackend, isApiError, setApiToken } from '../api/client'
import type { LoginArgs, LoginResult, SwitchRoleArgs } from '../api/contracts/auth'

// Kept here for existing imports; new code imports them from ./draftHelpers.
export { pushAudit, pushNotification } from './draftHelpers'

const STORAGE_KEY = 'phishguard-demo-v1'
const FLAGS_KEY = 'phishguard-demo-flags-v1'
const SESSION_KEY = 'phishguard-session'
const TOKEN_KEY = 'phishguard-session-token'

export type DataMode = 'mock' | 'backend'
export type ServiceOp = 'scan' | 'verify' | 'purge' | 'email'
export type SimOp = ServiceOp | 'save' | 'notify'
export type SimOutcome = 'ok' | 'unavailable' | 'failed' | 'partial'

export interface Toast {
  id: string
  text: string
  tone: 'success' | 'error' | 'info'
}

interface Snapshot {
  state: DemoState
  me: User | null
  version: number
}

interface Ctx {
  state: DemoState
  /** Mock mode only: change in-memory state. Feature screens call useApi() actions instead. */
  mutate: (fn: (draft: DemoState) => void) => void
  me: User | null
  mode: DataMode
  liveSync: boolean
  /** Latest state / user without waiting for a re-render (used by mock actions). */
  getState: () => DemoState
  getMe: () => User | null
  /** Backend mode: re-fetch the snapshot. Mock mode: no-op. */
  refresh: () => Promise<void>
  /** Logs in and resolves to the account actually used (see LoginPage). */
  login: (username: string, opts?: { password?: string; demo?: boolean }) => Promise<User | null>
  logout: () => void
  switchRole: (role: Role) => Promise<void>
  flags: DemoFlags
  setFlags: (f: Partial<DemoFlags>) => void
  resetDemo: () => Promise<void>
  simulate: (op: SimOp, opts?: { onSlow?: () => void; slowAfterMs?: number }) => Promise<SimOutcome>
  toasts: Toast[]
  toast: (text: string, tone?: Toast['tone']) => void
  dismissToast: (id: string) => void
}

const DemoContext = createContext<Ctx | null>(null)

const defaultFlags: DemoFlags = {
  slow: false,
  unavailable: { scan: false, verify: false, purge: false, email: false, forms: false },
  saveFailure: false,
  notifyFailure: false,
  purgePartial: false,
  persist: false,
}

function loadFlags(): DemoFlags {
  try {
    const raw = localStorage.getItem(FLAGS_KEY)
    if (raw) return { ...defaultFlags, ...JSON.parse(raw), saveFailure: false, notifyFailure: false }
  } catch {
    /* ignore */
  }
  return defaultFlags
}

function loadState(persist: boolean): DemoState {
  if (persist) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) return JSON.parse(raw) as DemoState
    } catch {
      /* ignore */
    }
  }
  return createSeed()
}

function loadSession(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

function loadToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  // null = still deciding (only when VITE_USE_BACKEND is set); the boot screen shows meanwhile.
  const [mode, setMode] = useState<DataMode | null>(BACKEND_REQUESTED ? null : 'mock')
  const [liveSync, setLiveSync] = useState(false)
  const [flags, setFlagsState] = useState<DemoFlags>(loadFlags)
  const [state, setState] = useState<DemoState>(() => (BACKEND_REQUESTED ? createSeed() : loadState(flags.persist)))
  const [session, setSession] = useState<string | null>(loadSession)
  const [token, setToken] = useState<string | null>(loadToken)
  const [serverMe, setServerMe] = useState<User | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const flagsRef = useRef(flags)
  flagsRef.current = flags
  const stateRef = useRef(state)
  stateRef.current = state
  const sessionRef = useRef(session)
  sessionRef.current = session
  const tokenRef = useRef(token)
  tokenRef.current = token
  const requestSeq = useRef(0)
  const versionRef = useRef(0)

  const me = useMemo(() => {
    if (mode === 'backend') return serverMe
    return state.users.find((u) => u.username === session) ?? null
  }, [mode, serverMe, state.users, session])
  const meRef = useRef(me)
  meRef.current = me

  const toast = useCallback((text: string, tone: Toast['tone'] = 'success') => {
    const id = uid('t')
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000)
  }, [])
  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  // Persist mock data / flags (mock mode only for data).
  useEffect(() => {
    try {
      localStorage.setItem(FLAGS_KEY, JSON.stringify(flags))
      if (mode === 'mock' && flags.persist) localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
      else if (mode === 'mock') localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* storage may be unavailable; the demo still works in memory */
    }
  }, [state, flags, mode])

  useEffect(() => {
    try {
      if (session) sessionStorage.setItem(SESSION_KEY, session)
      else sessionStorage.removeItem(SESSION_KEY)
    } catch {
      /* ignore */
    }
  }, [session])

  useEffect(() => {
    setApiToken(token)
    try {
      if (token) sessionStorage.setItem(TOKEN_KEY, token)
      else sessionStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignore */
    }
  }, [token])

  /** Fetch the snapshot using `withToken` and apply it, unless a newer request started meanwhile. */
  const loadSnapshot = useCallback(
    async (withToken: string | null = tokenRef.current): Promise<User | null> => {
      const seq = ++requestSeq.current
      let snap: Snapshot
      try {
        snap = await apiFetch<Snapshot>('GET', '/api/state', undefined, withToken)
      } catch (e) {
        // Session expired, revoked (UC3 deactivate/delete), or server reset.
        if (withToken && isApiError(e, 'UNAUTHENTICATED')) {
          const hadUser = !!meRef.current || !!sessionRef.current
          setToken(null)
          setApiToken(null)
          setSession(null)
          setServerMe(null)
          if (hadUser) toast(e.message || 'Your session has ended. Please log in again.', 'error')
          return loadSnapshotRef.current(null)
        }
        throw e
      }
      if (seq !== requestSeq.current) return snap.me
      versionRef.current = Math.max(versionRef.current, snap.version)
      setState(snap.state)
      setServerMe(snap.me)
      setSession(snap.me?.username ?? null)
      if (!snap.me) {
        setToken(null)
        setApiToken(null)
      }
      return snap.me
    },
    [toast],
  )
  const loadSnapshotRef = useRef(loadSnapshot)
  loadSnapshotRef.current = loadSnapshot

  // Decide the mode once at startup.
  useEffect(() => {
    if (!BACKEND_REQUESTED) return
    let cancelled = false
    ;(async () => {
      const ok = await detectBackend()
      if (cancelled) return
      if (ok) {
        try {
          await loadSnapshot(tokenRef.current)
          setMode('backend')
          return
        } catch {
          console.warn('[PhishGuard] Could not load data from the server. Running in mock mode.')
        }
      }
      setState(loadState(flagsRef.current.persist))
      setMode('mock')
    })()
    return () => {
      cancelled = true
    }
  }, [loadSnapshot])

  const refresh = useCallback(async () => {
    if (mode !== 'backend') return
    await loadSnapshot(tokenRef.current)
  }, [mode, loadSnapshot])

  // Real-time multi-window sync via Server-Sent Events + visibilitychange fallback.
  useEffect(() => {
    if (mode !== 'backend') return
    const es = new EventSource('/api/events')
    const handleEvent = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { version?: number }
        if (typeof data.version === 'number' && data.version > versionRef.current) {
          refresh().catch(() => undefined)
        }
      } catch {
        /* ignore malformed event */
      }
    }
    es.addEventListener('connected', (ev) => {
      setLiveSync(true)
      handleEvent(ev as MessageEvent)
    })
    es.addEventListener('sync', (ev) => {
      setLiveSync(true)
      handleEvent(ev as MessageEvent)
    })
    es.onerror = () => {
      setLiveSync(false)
    }
    const onShow = () => {
      if (document.visibilityState === 'visible') refresh().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      setLiveSync(false)
      es.close()
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [mode, refresh])

  const mutate = useCallback((fn: (d: DemoState) => void) => {
    setState((prev) => {
      const next = structuredClone(prev)
      fn(next)
      return next
    })
  }, [])

  const getState = useCallback(() => stateRef.current, [])
  const getMe = useCallback(() => meRef.current, [])

  const setFlags = useCallback((f: Partial<DemoFlags>) => setFlagsState((p) => ({ ...p, ...f })), [])

  /** The single place feature code reads Demo Controls flags (CLAUDE.md Section 11). */
  const simulate = useCallback(async (op: SimOp, opts: { onSlow?: () => void; slowAfterMs?: number } = {}): Promise<SimOutcome> => {
    const f = flagsRef.current
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    if (op === 'save') {
      await wait(350)
      if (f.saveFailure) {
        setFlagsState((p) => ({ ...p, saveFailure: false }))
        return 'failed'
      }
      return 'ok'
    }
    if (op === 'notify') {
      if (f.notifyFailure) {
        setFlagsState((p) => ({ ...p, notifyFailure: false }))
        return 'failed'
      }
      return 'ok'
    }
    // Long-running service call. Normal: ~1.8 s. Slow service: shows the "longer" dialog then finishes.
    if (f.slow) {
      await wait(opts.slowAfterMs ?? 1500)
      opts.onSlow?.()
      await wait(3000)
    } else {
      await wait(1800)
    }
    if (f.unavailable[op]) return 'unavailable'
    if (op === 'purge' && f.purgePartial) return 'partial'
    return 'ok'
  }, [])

  const login = useCallback(
    async (username: string, opts: { password?: string; demo?: boolean } = {}): Promise<User | null> => {
      if (mode === 'backend') {
        const res = await apiFetch<LoginResult>(
          'POST',
          '/api/auth/login',
          { username, password: opts.password, demo: opts.demo } satisfies LoginArgs,
          null,
        )
        const nextTok = res.token ?? null
        setToken(nextTok)
        setApiToken(nextTok)
        return loadSnapshot(nextTok)
      }
      // Mock mode: same resolution as legacy behavior, plus demo rejection if password is literally 'wrong'.
      if (!opts.demo && opts.password === 'wrong') {
        throw new ApiError('UNAUTHENTICATED', 'Invalid username or password.')
      }
      const users = stateRef.current.users
      const typed = username.trim().toLowerCase()
      const user = opts.demo
        ? users.find((u) => u.username === username)
        : (users.find((u) => (u.username.toLowerCase() === typed || u.email.toLowerCase() === typed) && u.role === 'general' && u.status === 'Active') ??
          users.find((u) => u.username === DEMO_ACCOUNTS.general))
      if (!user) return null
      const at = nowIso()
      setSession(user.username)
      mutate((s) => {
        const u = s.users.find((x) => x.username === user.username)
        if (u) u.lastLogin = at
        pushActivity(s, user.username, 'Login')
      })
      return { ...user, lastLogin: at }
    },
    [mode, mutate, loadSnapshot],
  )

  const logout = useCallback(() => {
    const curToken = tokenRef.current
    requestSeq.current++
    setToken(null)
    setApiToken(null)
    setSession(null)
    setServerMe(null)
    if (mode === 'backend') {
      if (curToken) apiFetch('POST', '/api/auth/logout', {}, curToken).catch(() => undefined)
      loadSnapshot(null).catch(() => undefined)
    }
  }, [mode, loadSnapshot])

  const switchRole = useCallback(
    async (role: Role) => {
      if (mode === 'backend') {
        const res = await apiFetch<LoginResult>('POST', '/api/auth/switch-role', { role } satisfies SwitchRoleArgs, tokenRef.current)
        const nextTok = res.token ?? null
        setToken(nextTok)
        setApiToken(nextTok)
        await loadSnapshot(nextTok)
      } else {
        setSession(DEMO_ACCOUNTS[role])
      }
    },
    [mode, loadSnapshot],
  )

  const resetDemo = useCallback(async () => {
    if (mode === 'backend') {
      const prevRole = meRef.current?.role ?? null
      await apiFetch('POST', '/api/demo/reset', {}, tokenRef.current)
      versionRef.current = 0
      if (prevRole) {
        const res = await apiFetch<LoginResult>('POST', '/api/auth/switch-role', { role: prevRole } satisfies SwitchRoleArgs, null)
        const nextTok = res.token ?? null
        setToken(nextTok)
        setApiToken(nextTok)
        await loadSnapshot(nextTok)
      } else {
        await loadSnapshot(null)
      }
    } else {
      try {
        localStorage.removeItem(STORAGE_KEY)
      } catch {
        /* ignore */
      }
      setState(createSeed())
    }
    toast('Demo data has been reset.', 'info')
  }, [mode, loadSnapshot, toast])

  const value = useMemo<Ctx>(
    () => ({
      state,
      mutate,
      me,
      mode: mode ?? 'mock',
      liveSync,
      getState,
      getMe,
      refresh,
      login,
      logout,
      switchRole,
      flags,
      setFlags,
      resetDemo,
      simulate,
      toasts,
      toast,
      dismissToast,
    }),
    [state, mutate, me, mode, liveSync, getState, getMe, refresh, login, logout, switchRole, flags, setFlags, resetDemo, simulate, toasts, toast, dismissToast],
  )
  if (mode === null) return <BootScreen />
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>
}

/** Shown only in full mode while the app checks for the local server and loads data. */
function BootScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600" role="status" aria-live="polite">
      Connecting to the PhishGuard server…
    </div>
  )
}

export function useDemo() {
  const c = useContext(DemoContext)
  if (!c) throw new Error('useDemo must be used inside DemoStoreProvider')
  return c
}

/** Convenience: the logged-in user, asserted non-null (routes are guarded). */
export function useMe(): User {
  const { me } = useDemo()
  if (!me) throw new Error('Not logged in')
  return me
}
