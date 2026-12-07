// Command palette (Ctrl+K or Cmd+K): jump to any page the current role can reach, switch view, or change theme.
// Built on the native <dialog> so focus stays inside and Escape closes it.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Moon, Repeat, Search, Sun, type LucideIcon } from 'lucide-react'
import { useDemo } from '../../store/DemoStore'
import { ROLE_LABEL, type Role } from '../../store/types'
import { useTheme } from '../../lib/theme'
import { HOME, NAV } from './nav'

interface Command {
  id: string
  label: string
  group: string
  icon: LucideIcon
  run: () => void
}

export function useCommandPaletteHotkey(onOpen: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpen()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onOpen])
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { me, switchRole, toast } = useDemo()
  const { theme, toggleTheme } = useTheme()
  const nav = useNavigate()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      setQuery('')
      setActive(0)
      inputRef.current?.focus()
    }
    if (!open && d.open) d.close()
  }, [open])

  const commands = useMemo<Command[]>(() => {
    if (!me) return []
    const go = (to: string) => () => {
      onClose()
      nav(to)
    }
    const pages: Command[] = NAV[me.role].flatMap((sec) => sec.items.map((it) => ({ id: `nav:${it.to}`, label: it.label, group: sec.title, icon: it.icon, run: go(it.to) })))
    const views: Command[] = (Object.keys(ROLE_LABEL) as Role[])
      .filter((r) => r !== me.role)
      .map((r) => ({
        id: `role:${r}`,
        label: `Switch view to ${ROLE_LABEL[r]}`,
        group: 'Switch view',
        icon: Repeat,
        run: () => {
          onClose()
          switchRole(r)
            .then(() => nav(HOME[r]))
            .catch(() => toast('Unable to switch view. Please try again.', 'error'))
        },
      }))
    const appearance: Command = {
      id: 'theme',
      label: theme === 'immersive' ? 'Use classic light theme' : 'Use immersive dark theme',
      group: 'Appearance',
      icon: theme === 'immersive' ? Sun : Moon,
      run: () => {
        onClose()
        toggleTheme()
      },
    }
    return [...pages, ...views, appearance]
  }, [me, nav, onClose, switchRole, toast, theme, toggleTheme])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter((c) => `${c.label} ${c.group}`.toLowerCase().includes(q))
  }, [commands, query])

  const clamped = Math.min(active, Math.max(0, results.length - 1))

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) + 1) % results.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (results.length ? (Math.min(i, results.length - 1) - 1 + results.length) % results.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      results[clamped]?.run()
    }
  }

  useEffect(() => {
    document.getElementById(`pg-cmd-${clamped}`)?.scrollIntoView({ block: 'nearest' })
  }, [clamped])

  let lastGroup = ''
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
      style={{ marginTop: '12vh' }}
      className="w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl"
      aria-label="Command palette"
    >
      {open && (
        <div onKeyDown={onKeyDown}>
          <div className="flex items-center gap-3 border-b border-slate-200 px-4">
            <Search className="h-5 w-5 text-slate-400" aria-hidden />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              placeholder="Search pages and actions"
              aria-label="Search pages and actions"
              aria-controls="pg-cmd-list"
              aria-activedescendant={results.length ? `pg-cmd-${clamped}` : undefined}
              role="combobox"
              aria-expanded="true"
              style={{ outline: 'none' }}
              className="h-14 w-full bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
            />
            <kbd className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-500">Esc</kbd>
          </div>
          <ul id="pg-cmd-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto py-2">
            {results.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">No matches for "{query}"</li>}
            {results.map((c, i) => {
              const header = c.group !== lastGroup ? c.group : null
              lastGroup = c.group
              const selected = i === clamped
              return (
                <li key={c.id} role="presentation">
                  {header && <div className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{header}</div>}
                  <div
                    id={`pg-cmd-${i}`}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => setActive(i)}
                    onClick={() => c.run()}
                    className={`mx-2 flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm ${selected ? 'bg-accent-50 text-accent-800' : 'text-slate-700'}`}
                  >
                    <c.icon className="h-4 w-4 shrink-0" aria-hidden />
                    <span className="flex-1">{c.label}</span>
                    {selected && <CornerDownLeft className="h-4 w-4 opacity-60" aria-hidden />}
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="flex items-center gap-4 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-500">
            <span>
              <kbd className="font-sans">↑</kbd> <kbd className="font-sans">↓</kbd> to move
            </span>
            <span>
              <kbd className="font-sans">Enter</kbd> to open
            </span>
          </div>
        </div>
      )}
    </dialog>
  )
}
