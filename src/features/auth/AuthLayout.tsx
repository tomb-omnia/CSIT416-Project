import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { GraduationCap, Radar, ShieldCheck, Siren } from 'lucide-react'
import { Ambient, Logo, ThemeToggle } from '../../components/layout/AppShell'
import { DemoControls } from '../../components/layout/DemoControls'
import { Toasts } from '../../components/ui/Banner'
import { prefersReducedMotion } from '../../lib/theme'

/** Drifting network of nodes behind the brand panel. Decorative only; static when motion is reduced. */
function Constellation() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = prefersReducedMotion()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let w = 0
    let h = 0
    let raf = 0
    const nodes = Array.from({ length: 56 }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.00045, vy: (Math.random() - 0.5) * 0.00045, r: 1 + Math.random() * 1.6 }))
    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      for (const n of nodes) {
        if (!still) {
          n.x += n.vx
          n.y += n.vy
          if (n.x < 0 || n.x > 1) n.vx *= -1
          if (n.y < 0 || n.y > 1) n.vy *= -1
        }
      }
      const max = Math.min(160, w / 4)
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = (nodes[i].x - nodes[j].x) * w
          const dy = (nodes[i].y - nodes[j].y) * h
          const d = Math.hypot(dx, dy)
          if (d < max) {
            ctx.strokeStyle = `rgba(120, 160, 255, ${0.22 * (1 - d / max)})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(nodes[i].x * w, nodes[i].y * h)
            ctx.lineTo(nodes[j].x * w, nodes[j].y * h)
            ctx.stroke()
          }
        }
      }
      for (const n of nodes) {
        ctx.fillStyle = 'rgba(170, 200, 255, 0.85)'
        ctx.beginPath()
        ctx.arc(n.x * w, n.y * h, n.r, 0, Math.PI * 2)
        ctx.fill()
      }
      if (!still) raf = requestAnimationFrame(draw)
    }
    resize()
    draw()
    const onResize = () => {
      resize()
      if (still) draw()
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])
  return <canvas ref={ref} className="pg-constellation" aria-hidden />
}

const highlights = [
  { icon: Radar, title: 'Scan before you click', text: 'Check links, attachments, and senders in seconds.' },
  { icon: Siren, title: 'Report in one step', text: 'Send suspicious email and scam calls straight to the security team.' },
  { icon: GraduationCap, title: 'Train to spot the tells', text: 'Hands-on modules and inbox simulations build lasting habits.' },
]

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-gradient-to-b from-accent-50 to-slate-50">
      <Ambient />
      {/* Brand panel: always dark so the network effect reads in both themes. */}
      <aside className="no-print relative hidden w-[46%] max-w-[720px] overflow-hidden bg-[#060a14] text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_0%_0%,rgb(47_95_240/0.45),transparent_60%),radial-gradient(90%_70%_at_100%_100%,rgb(99_102_241/0.3),transparent_60%)]" aria-hidden />
        <Constellation />
        <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-[#060a14] via-[#060a14]/80 to-transparent" aria-hidden />
        <div className="relative p-10">
          <div className="flex items-center gap-2 text-lg font-semibold">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-[#6a95ff] to-[#1d3fa8] shadow-[0_0_24px_rgb(63_114_247/0.7)]">
              <ShieldCheck className="h-5 w-5" aria-hidden />
            </span>
            PhishGuard
          </div>
        </div>
        <div className="pg-page-enter relative px-10 pb-12">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#9bb8ff]">Phishing defense platform</p>
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-tight">Stop phishing before it lands in anyone's inbox.</h2>
          <ul className="pg-stagger mt-8 space-y-5">
            {highlights.map((h, i) => (
              <li key={h.title} className="flex gap-4" style={{ ['--i' as string]: i + 2 }}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[#9bb8ff] backdrop-blur">
                  <h.icon className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-medium">{h.title}</span>
                  <span className="block text-sm text-[#a4b0c7]">{h.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="pg-content flex flex-1 flex-col items-center px-4 py-10">
        <div className="flex w-full max-w-lg items-center justify-between">
          <Logo to="/login" />
          <ThemeToggle />
        </div>
        <div className="pg-page-enter my-auto w-full max-w-lg py-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-900/5 backdrop-blur">
            <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
            {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
          <p className="mt-6 text-center text-xs text-slate-500">
            <Link to="/about" className="underline">About PhishGuard</Link>
          </p>
        </div>
      </div>
      <DemoControls />
      <Toasts />
    </div>
  )
}
