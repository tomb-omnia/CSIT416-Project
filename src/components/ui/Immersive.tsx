// Immersive dashboard pieces: hero panel, ring gauge, animated counters, live feed, spotlight hover.
// Purely presentational. All numbers come from the store, so nothing here invents data.

import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { prefersReducedMotion } from '../../lib/theme'

/** Sets --mx / --my on the hovered element so .pg-spotlight can follow the cursor. */
export function trackSpotlight(e: MouseEvent<HTMLElement>) {
  const el = e.currentTarget
  const r = el.getBoundingClientRect()
  el.style.setProperty('--mx', `${e.clientX - r.left}px`)
  el.style.setProperty('--my', `${e.clientY - r.top}px`)
}

/** Stagger index for .pg-stagger / .pg-feed children. */
export function stagger(i: number): CSSProperties {
  return { ['--i' as string]: i } as CSSProperties
}

/** Animates from 0 to `target` once, and smoothly to any new target after that. */
export function useCountUp(target: number, duration = 900) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0))
  const current = useRef(value)
  useEffect(() => {
    if (prefersReducedMotion()) {
      current.current = target
      setValue(target)
      return
    }
    const from = current.current
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const next = from + (target - from) * (1 - Math.pow(1 - t, 3))
      current.current = next
      setValue(next)
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return value
}

/** Renders a number (or a string such as "75%") with a count-up animation. */
export function CountUp({ value }: { value: number | string }) {
  const match = typeof value === 'string' ? /^(-?\d+(?:\.\d+)?)(.*)$/.exec(value) : null
  const num = typeof value === 'number' ? value : match ? Number(match[1]) : 0
  const suffix = match ? match[2] : ''
  const shown = useCountUp(num)
  if (typeof value === 'string' && !match) return <>{value}</>
  return (
    <>
      {Math.round(shown).toLocaleString()}
      {suffix}
    </>
  )
}

/** Circular gauge. Accent colored unless a status tone is passed (status colors keep their meaning). */
export function PostureRing({ value, label, caption, tone }: { value: number; label: string; caption?: string; tone?: 'green' | 'red' | 'yellow' }) {
  const pct = Math.max(0, Math.min(100, value))
  const [drawn, setDrawn] = useState(() => (prefersReducedMotion() ? pct : 0))
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(pct))
    return () => cancelAnimationFrame(id)
  }, [pct])
  const gradId = `pg-ring-${useId().replace(/:/g, '')}`
  const r = 52
  const c = 2 * Math.PI * r
  const stroke = tone === 'green' ? '#22c55e' : tone === 'red' ? '#ef4444' : tone === 'yellow' ? '#eab308' : `url(#${gradId})`
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${Math.round(pct)}%`}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6a95ff" />
              <stop offset="100%" stopColor="#2f5ff0" />
            </linearGradient>
          </defs>
          <circle cx="64" cy="64" r={r} fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-200" />
          <circle cx="64" cy="64" r={r} fill="none" stroke={stroke} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (drawn / 100) * c} className="pg-ring" />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-slate-900">
            <CountUp value={`${Math.round(pct)}%`} />
          </span>
        </div>
      </div>
      <div>
        <div className="font-semibold text-slate-900">{label}</div>
        {caption && <div className="mt-0.5 max-w-[14rem] text-sm text-slate-600">{caption}</div>}
      </div>
    </div>
  )
}

/** Large greeting panel for dashboards. `aside` renders on the right (usually a PostureRing). */
export function HeroPanel({ eyebrow, title, subtitle, aside, children }: { eyebrow?: ReactNode; title: string; subtitle?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <section className="pg-hero pg-page-enter mb-6 p-6 md:p-8">
      <div className="pg-hero__scan" aria-hidden />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="min-w-0">
          {eyebrow && (
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent-700">
              <span className="pg-live" aria-hidden />
              {eyebrow}
            </div>
          )}
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900 md:text-4xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-slate-600">{subtitle}</p>}
          {children && <div className="mt-5">{children}</div>}
        </div>
        {aside && <div className="shrink-0">{aside}</div>}
      </div>
    </section>
  )
}

/** "Monday, December 7 · 5:14 PM", updated every 30 seconds. */
export function LiveClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(id)
  }, [])
  const day = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return (
    <span>
      {day} · {time}
    </span>
  )
}

/** "just now", "12 min ago", "3 h ago", "5 d ago", or a date for anything older. */
export function timeAgo(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime())
  const min = Math.round(diff / 60_000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.round(h / 24)
  if (d < 30) return `${d} d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function greeting(d = new Date()) {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

/** Stat tile with an animated value. Status tones only where the number has that meaning. */
export function StatTile({ label, value, tone, icon: Icon, index = 0 }: { label: string; value: number | string; tone?: 'red' | 'green'; icon?: LucideIcon; index?: number }) {
  const color = tone === 'red' ? 'text-red-700' : tone === 'green' ? 'text-green-700' : 'text-slate-900'
  return (
    <div style={stagger(index)} onMouseMove={trackSpotlight} className="pg-spotlight pg-lift rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className={`text-3xl font-semibold tabular-nums ${color}`}>
          <CountUp value={value} />
        </div>
        {Icon && (
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-50 text-accent-700">
            <Icon className="h-4.5 w-4.5" aria-hidden />
          </span>
        )}
      </div>
      <div className="mt-1 text-sm text-slate-600">{label}</div>
    </div>
  )
}

export interface FeedItem {
  id: string
  icon: LucideIcon
  text: ReactNode
  meta: string
  to?: string
  tone?: 'red' | 'green' | 'yellow'
}

/** Activity stream built from real store records, newest first. */
export function LiveFeed({ title, items, empty, action }: { title: string; items: FeedItem[]; empty: string; action?: ReactNode }) {
  const toneCls = (t?: FeedItem['tone']) =>
    t === 'red' ? 'bg-red-50 text-red-700' : t === 'green' ? 'bg-green-50 text-green-700' : t === 'yellow' ? 'bg-yellow-50 text-yellow-800' : 'bg-accent-50 text-accent-700'
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <span className="pg-live" aria-hidden />
          {title}
        </h2>
        {action}
      </header>
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="pg-feed divide-y divide-slate-100">
          {items.map((it, i) => {
            const body = (
              <>
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${toneCls(it.tone)}`}>
                  <it.icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-slate-800">{it.text}</span>
                  <span className="block text-xs text-slate-500">{it.meta}</span>
                </span>
              </>
            )
            return (
              <li key={it.id} style={stagger(i)}>
                {it.to ? (
                  <Link to={it.to} className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-start gap-3 px-5 py-3">{body}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
