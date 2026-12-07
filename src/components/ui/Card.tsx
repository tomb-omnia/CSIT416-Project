import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronLeft, type LucideIcon } from 'lucide-react'
import { stagger, trackSpotlight } from './Immersive'

export function Card({ children, className = '', title, actions }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-3">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

export function PageHeader({ title, subtitle, back, actions }: { title: string; subtitle?: ReactNode; back?: { to: string; label: string }; actions?: ReactNode }) {
  return (
    <div className="mb-6">
      {back && (
        <Link to={back.to} className="mb-2 inline-flex items-center gap-1 text-sm text-accent-700 hover:underline">
          <ChevronLeft className="h-4 w-4" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  )
}

export interface Tile {
  to: string
  label: string
  description: string
  icon: LucideIcon
  badge?: number
}
export function TileGrid({ tiles, columns = 3 }: { tiles: Tile[]; columns?: 2 | 3 }) {
  return (
    <div className={`pg-stagger grid gap-4 sm:grid-cols-2 ${columns === 3 ? 'xl:grid-cols-3' : ''}`}>
      {tiles.map((t, i) => (
        <Link
          key={t.to + t.label}
          to={t.to}
          style={stagger(i)}
          onMouseMove={trackSpotlight}
          className="pg-spotlight pg-lift group relative flex gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-accent-500 hover:shadow-md"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-700 ring-1 ring-accent-500/20 transition-transform duration-300 group-hover:scale-110">
            <t.icon className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 pr-6">
            <div className="font-semibold text-slate-900 group-hover:text-accent-700">{t.label}</div>
            <div className="mt-0.5 text-sm text-slate-600">{t.description}</div>
          </div>
          {t.badge ? (
            <span className="absolute right-3 top-3 rounded-full bg-accent-700 px-2 py-0.5 text-xs font-semibold text-white shadow-[0_0_12px_rgb(63_114_247/0.6)]">{t.badge}</span>
          ) : (
            <ArrowUpRight className="absolute right-3 top-3 h-4 w-4 text-slate-400 opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden />
          )}
        </Link>
      ))}
    </div>
  )
}

export function EmptyState({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'error' }) {
  return <div className={`rounded-md border border-dashed px-4 py-8 text-center ${tone === 'error' ? 'border-red-300 text-red-700' : 'border-slate-300 text-slate-500'}`}>{children}</div>
}

export function DetailList({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-medium text-slate-500">{k}</dt>
          <dd className="text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
