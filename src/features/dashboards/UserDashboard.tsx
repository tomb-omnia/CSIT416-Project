// User Dashboard (General User landing page).

import { Link } from 'react-router-dom'
import { HeartPulse, Inbox, Link2, Mail, Paperclip, Phone, UserCheck, Megaphone, ShieldCheck, GraduationCap } from 'lucide-react'
import { useDemo, useMe } from '../../store/DemoStore'
import { Card, TileGrid } from '../../components/ui/Card'
import { HeroPanel, LiveClock, LiveFeed, PostureRing, greeting, timeAgo, type FeedItem } from '../../components/ui/Immersive'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Banner } from '../../components/ui/Banner'
import { fmtDate, fmtDateTime, isPastDeadline } from '../../lib/dates'
import { LinkButton } from '../../components/ui/Button'
import { BulletinBanners } from './BulletinBanners'

export default function UserDashboard() {
  const { state } = useDemo()
  const me = useMe()
  const assigned = state.assignments.filter((a) => a.username === me.username && a.status !== 'Completed')
  const notes = state.notifications.filter((n) => n.to === me.username).slice(0, 4)
  const pendingAck = state.advisories.filter((a) => a.status === 'Published' && a.requireAck && !a.acks.includes(me.username))
  const allMine = state.assignments.filter((a) => a.username === me.username)
  const completed = allMine.filter((a) => a.status === 'Completed').length
  const progress = allMine.length === 0 ? 100 : Math.round((completed / allMine.length) * 100)
  const myReports = state.reports.filter((r) => r.reporter === me.username)
  const myScans = state.scans.filter((s) => s.username === me.username)
  const unreadInbox = state.inbox.filter((m) => m.recipient === me.username && !m.purged && !m.read).length

  const activity: FeedItem[] = [
    ...myReports.map((r) => ({
      at: r.submittedAt,
      item: { id: `r-${r.id}`, icon: r.kind === 'email' ? Mail : Phone, text: r.kind === 'email' ? `Reported email: ${r.subject}` : `Reported ${r.incidentType.toLowerCase()}`, meta: `${r.status} · ${timeAgo(r.submittedAt)}`, to: '/my-reports' },
    })),
    ...myScans.map((s) => ({
      at: s.at,
      item: {
        id: `s-${s.id}`,
        icon: s.kind === 'Link' ? Link2 : Paperclip,
        text: `${s.kind} scan: ${s.target}`,
        meta: `${s.verdict} · ${timeAgo(s.at)}`,
        to: '/scan-history',
        tone: s.verdict === 'Malicious' ? ('red' as const) : s.verdict === 'Safe' ? ('green' as const) : ('yellow' as const),
      },
    })),
    ...state.verifications
      .filter((v) => v.username === me.username)
      .map((v) => ({
        at: v.at,
        item: {
          id: `v-${v.id}`,
          icon: UserCheck,
          text: `Sender check: ${v.email}`,
          meta: `${v.result} · ${timeAgo(v.at)}`,
          tone: v.result === 'No Known threats detected' ? ('green' as const) : v.result === 'Unable to Verify' ? ('yellow' as const) : ('red' as const),
        },
      })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 5)
    .map((x) => x.item)

  return (
    <>
      <BulletinBanners />
      {pendingAck.map((a) => (
        <Banner key={a.id} tone="info" className="mb-4" title={`Advisory requires your acknowledgment: ${a.title}`} action={<Link to={`/advisories/${a.id}`} className="whitespace-nowrap text-sm font-medium underline">Open advisory</Link>} />
      ))}
      <HeroPanel
        eyebrow={<>Personal security center · <LiveClock /></>}
        title={`${greeting()}, ${me.name.split(' ')[0]}`}
        subtitle="Your training, reports, and quick security tools."
        aside={<PostureRing value={progress} label="Training progress" caption={`${completed} of ${allMine.length} assigned module(s) completed.`} />}
      >
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
            <ShieldCheck className="h-4 w-4 text-accent-700" aria-hidden /> {myReports.length} report(s) submitted
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
            <Link2 className="h-4 w-4 text-accent-700" aria-hidden /> {myScans.length} scan(s) run
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700">
            <GraduationCap className="h-4 w-4 text-accent-700" aria-hidden /> {assigned.length} training(s) outstanding
          </span>
        </div>
      </HeroPanel>

      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Quick actions</h2>
      <TileGrid
        tiles={[
          { to: '/inbox', label: 'My Inbox', description: 'Read messages and report suspicious emails directly.', icon: Inbox, badge: unreadInbox },
          { to: '/report/email', label: 'Report Suspicious Email', description: 'Send a suspicious email to the security team.', icon: Mail },
          { to: '/report/phone-text', label: 'Report Phone/Text Incident', description: 'Report a scam call or text message.', icon: Phone },
          { to: '/scan/link', label: 'Scan Link', description: 'Check a link before you open it.', icon: Link2 },
          { to: '/scan/attachment', label: 'Scan Attachment', description: 'Check a file before you open it.', icon: Paperclip },
          { to: '/verify-sender', label: 'Verify Email Sender', description: 'Check whether a sender is legitimate.', icon: UserCheck },
          { to: '/checkup', label: 'Personal Security Checkup', description: 'Score your security habits.', icon: HeartPulse },
        ]}
      />

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Assigned training" actions={<LinkButton to="/my-training" variant="ghost">View all</LinkButton>}>
          {assigned.length === 0 ? (
            <p className="text-slate-500">You have no outstanding training. Nice work.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {assigned.map((a) => {
                const m = state.modules.find((x) => x.id === a.moduleId)
                const overdue = isPastDeadline(a.deadline)
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <Link to={`/my-training/${a.moduleId}`} className="font-medium text-accent-700 hover:underline">
                        {m?.title}
                      </Link>
                      <div className={`text-sm ${overdue ? 'font-medium text-red-700' : 'text-slate-500'}`}>
                        {a.deadline ? `${overdue ? 'Overdue, was due' : 'Due'} ${fmtDate(a.deadline)}` : 'No deadline'}
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
        <div className="space-y-6">
        <LiveFeed title="Your recent activity" items={activity} empty="Reports and scans you run will show up here." />
        <Card title="Recent notifications" actions={<LinkButton to="/notifications" variant="ghost">All</LinkButton>}>
          {notes.length === 0 ? (
            <p className="text-slate-500">No notifications.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {notes.map((n) => (
                <li key={n.id}>
                  <div className={n.read ? 'text-slate-600' : 'font-medium'}>{n.text}</div>
                  <div className="text-xs text-slate-500">{fmtDateTime(n.at)}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        </div>
      </div>
      <div className="mt-6 text-sm text-slate-600">
        <Megaphone className="mr-1 inline h-4 w-4" aria-hidden /> See all <Link to="/bulletins" className="text-accent-700 underline">bulletins</Link> and{' '}
        <Link to="/advisories" className="text-accent-700 underline">advisories</Link>.
      </div>
    </>
  )
}
