// Visual theme: "immersive" (dark command-center look, the default) or "classic" (original light look).
// The choice is a per-browser convenience, so it lives in localStorage wrapped in try/catch.
// The theme is applied as a data-theme attribute on <html>; index.css does the rest.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type Theme = 'immersive' | 'classic'
const KEY = 'phishguard-theme'

function readStored(): Theme {
  try {
    const v = window.localStorage.getItem(KEY)
    return v === 'classic' ? 'classic' : 'immersive'
  } catch {
    return 'immersive'
  }
}

/** Call once before the first render so the page never flashes the wrong theme. */
export function initTheme() {
  document.documentElement.dataset.theme = readStored()
}

interface ThemeCtx {
  theme: Theme
  setTheme: (t: Theme) => void
  toggleTheme: () => void
}
const Ctx = createContext<ThemeCtx>({ theme: 'immersive', setTheme: () => undefined, toggleTheme: () => undefined })

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readStored)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem(KEY, theme)
    } catch {
      // Storage can be unavailable (private mode, blocked). The theme still applies for this visit.
    }
  }, [theme])
  const setTheme = useCallback((t: Theme) => setThemeState(t), [])
  const toggleTheme = useCallback(() => setThemeState((t) => (t === 'immersive' ? 'classic' : 'immersive')), [])
  return <Ctx.Provider value={{ theme, setTheme, toggleTheme }}>{children}</Ctx.Provider>
}

export function useTheme() {
  return useContext(Ctx)
}

/** True when the visitor asked the OS for less motion. */
export function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
