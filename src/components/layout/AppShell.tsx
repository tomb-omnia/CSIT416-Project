// AppShell: TopBar (logo, NotificationBell, account menu with role switching) + role-filtered Sidebar.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, Check, ChevronDown, LogOut, Menu, Moon, Search, ShieldCheck, Sun, X } from 'lucide-react'
import { useDemo } from '../../store/DemoStore'
import { useApi } from '../../api'
import { ROLE_LABEL, type Role } from '../../store/types'
import { HOME, NAV } from './nav'
import { fmtDateTime } from '../../lib/dates'
import { DemoControls } from './DemoControls'
import { Toasts } from '../ui/Banner'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { useDismiss } from '../ui/useDismiss'
import { useTheme } from '../../lib/theme'
import { CommandPalette, useCommandPaletteHotkey } from './CommandPalette'

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2 font-semibold text-slate-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent-500 to-accent-800 text-white shadow-[0_0_18px_-2px_rgb(59_111_246/0.7)]">
        <ShieldCheck className="h-5 w-5" aria-hidden />
      </span>
      <span className="text-lg">PhishGuard</span>
    </Link>
  )
}

/** Drifting glow fields and grid behind the app. Shown only in the immersive theme (index.css). */
export function Ambient() {
  return (
    <div className="pg-ambient no-print" aria-hidden>
      <div className="pg-ambient__grid" />
      <div className="pg-ambient__orb pg-ambient__orb--a" />
      <div className="pg-ambient__orb pg-ambient__orb--b" />
      <div className="pg-ambient__orb pg-ambient__orb--c" />
    </div>
  )
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme()
  const immersive = theme === 'immersive'
  return (
    <button
      onClick={toggleTheme}
      className={`rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 ${className}`}
      aria-label={immersive ? 'Switch to classic light theme' : 'Switch to immersive dark theme'}
      title={immersive ? 'Classic light theme' : 'Immersive dark theme'}
    >
      {immersive ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
    </button>
  )
}

/** Account button in the top bar. Role switching and Log out live inside the menu. */
function AccountMenu() {
  const { me, switchRole, logout, toast } = useDemo()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, close)
  if (!me) return null
  const initials = me.name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const choose = (r: Role) => {
    setOpen(false)
    if (r === me.role) return
    switchRole(r)
      .then(() => nav(HOME[r]))
      .catch(() => toast('Unable to switch view. Please try again.', 'error'))
  }
  const item = 'flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-slate-50'
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-md p-1 hover:bg-slate-100" aria-label={`Account menu for ${me.name}`} aria-expanded={open}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-100 text-xs font-semibold text-accent-800" aria-hidden>
          {initials}
        </span>
        <span className="hidden text-sm font-medium md:inline">{me.name}</span>
        <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-semibold">{me.name}</div>
            <div className="text-xs text-slate-500">
              {me.username} · {ROLE_LABEL[me.role]}
            </div>
          </div>
          <div className="border-b border-slate-200 py-1">
            <div className="px-4 py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Switch view</div>
            {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
              <button key={r} onClick={() => choose(r)} className={item} aria-current={r === me.role ? 'true' : undefined}>
                <Check className={`h-4 w-4 text-accent-700 ${r === me.role ? '' : 'invisible'}`} aria-hidden />
                {ROLE_LABEL[r]}
              </button>
            ))}
          </div>
          <button
            onClick={() => {
              logout()
              nav('/login')
            }}
            className={`${item} text-slate-700`}
          >
            <LogOut className="h-4 w-4" aria-hidden /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

function NotificationBell() {
  const { me, state } = useDemo()
  const api = useApi()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const nav = useNavigate()
  const close = useCallback(() => setOpen(false), [])
  useDismiss(ref, close)
  if (!me) return null
  const mine = state.notifications.filter((n) => n.to === me.username)
  const unread = mine.filter((n) => !n.read).length
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-md p-2 hover:bg-slate-100" aria-label={`Notifications, ${unread} unread`} aria-expanded={open}>
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-96 rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-2">
            <span className="font-semibold">Notifications</span>
            <button className="text-xs text-accent-700 hover:underline" onClick={() => api.notifications.markAllRead().catch(() => undefined)}>
              Mark all read
            </button>
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {mine.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No notifications</li>}
            {mine.slice(0, 6).map((n) => (
              <li key={n.id}>
                <button
                  className={`block w-full px-4 py-3 text-left text-sm hover:bg-slate-50 ${n.read ? 'text-slate-600' : 'font-medium text-slate-900'}`}
                  onClick={() => {
                    api.notifications.markRead({ id: n.id }).catch(() => undefined)
                    setOpen(false)
                    if (n.link) nav(n.link)
                  }}
                >
                  {!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-accent-600" aria-label="unread" />}
                  {n.text}
                  <div className="mt-0.5 text-xs font-normal text-slate-500">{fmtDateTime(n.at)}</div>
                </button>
              </li>
            ))}
          </ul>
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t px-4 py-2 text-center text-sm text-accent-700 hover:bg-slate-50">
            View all notifications
          </Link>
        </div>
      )}
    </div>
  )
}

function Sidebar({ role, onNavigate, unreadInbox }: { role: Role; onNavigate?: () => void; unreadInbox: number }) {
  return (
    <nav aria-label="Main" className="space-y-5 p-4">
      {NAV[role].map((sec) => (
        <div key={sec.title}>
          <div className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{sec.title}</div>
          <ul className="space-y-0.5">
            {sec.items.map((it) => (
              <li key={it.to}>
                <NavLink
                  to={it.to}
                  end={it.end}
                  onClick={onNavigate}
                  className={({ isActive }) => `relative flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors ${isActive ? 'bg-accent-50 font-semibold text-accent-800 before:absolute before:-left-4 before:top-1 before:bottom-1 before:w-[3px] before:rounded-r before:bg-accent-500 before:shadow-[0_0_12px_rgb(106_149_255/0.9)]' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'}`}
                >
                  <it.icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="flex-1">{it.label}</span>
                  {it.to === '/inbox' && unreadInbox > 0 && (
                    <span className="rounded-full bg-accent-600 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                      {unreadInbox}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

export function AppShell() {
  const { me, state, mode, liveSync } = useDemo()
  const { pathname } = useLocation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const openPalette = useCallback(() => setPaletteOpen(true), [])
  const closePalette = useCallback(() => setPaletteOpen(false), [])
  useCommandPaletteHotkey(openPalette)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  if (!me) return null
  const unreadInbox = state.inbox.filter((m) => m.recipient === me.username && !m.purged && !m.read).length
  return (
    <div className="min-h-screen">
      <Ambient />
      <header className="pg-glass no-print sticky top-0 z-30 flex h-14 items-center gap-4 border-b border-slate-200 px-4">
        <button className="rounded p-1.5 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen((o) => !o)} aria-label="Toggle menu">
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        <Logo to={HOME[me.role]} />
        <button
          onClick={openPalette}
          className="ml-4 hidden h-9 w-72 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-700 md:flex"
          aria-label="Search pages and actions (Ctrl+K)"
        >
          <Search className="h-4 w-4" aria-hidden />
          <span className="flex-1 text-left">Search or jump to</span>
          <kbd className="rounded border border-slate-300 px-1.5 text-[11px] font-sans">Ctrl K</kbd>
        </button>
        <div className="ml-auto flex items-center gap-1">
          {mode === 'backend' && (
            <span
              className={`mr-1 hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                liveSync ? 'border-green-200 bg-green-50 text-green-800' : 'border-yellow-200 bg-yellow-50 text-yellow-800'
              }`}
              title={liveSync ? 'Connected to local backend with real-time SSE sync' : 'Connecting to real-time sync…'}
            >
              <span className={`h-2 w-2 rounded-full ${liveSync ? 'bg-green-600 animate-pulse' : 'bg-yellow-500'}`} aria-hidden />
              {liveSync ? 'Live' : 'Syncing…'}
            </span>
          )}
          <button onClick={openPalette} className="rounded-md p-2 hover:bg-slate-100 md:hidden" aria-label="Search pages and actions">
            <Search className="h-5 w-5" aria-hidden />
          </button>
          <ThemeToggle />
          <NotificationBell />
          <AccountMenu />
        </div>
      </header>
      <div className="pg-content flex">
        <aside className={`pg-glass no-print fixed inset-y-14 left-0 z-20 w-64 overflow-y-auto border-r border-slate-200 lg:sticky lg:top-14 lg:block lg:h-[calc(100vh-3.5rem)] ${mobileOpen ? 'block' : 'hidden'}`}>
          <Sidebar role={me.role} unreadInbox={unreadInbox} onNavigate={() => setMobileOpen(false)} />
        </aside>
        <main className="min-w-0 flex-1 px-6 py-8 lg:px-10">
          {/* Keyed by path so each page plays its entrance and a failed page is cleared without losing app data. */}
          <div key={pathname} className="pg-page-enter mx-auto max-w-6xl">
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={closePalette} />
      <DemoControls />
      <Toasts />
    </div>
  )
}
