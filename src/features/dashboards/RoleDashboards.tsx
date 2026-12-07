// Security Console (CSO), Training Management (TC), Administrator Dashboard (SA).

import {
  Activity,
  AlertTriangle,
  Ban,
  BarChart3,
  CalendarClock,
  ClipboardCheck,
  FilePlus2,
  FileSearch,
  Fish,
  Flag,
  FolderSearch,
  GraduationCap,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Megaphone,
  MessageSquareWarning,
  Paperclip,
  Phone,
  ScrollText,
  Settings2,
  ShieldAlert,
  Siren,
  Target,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react'
import { useDemo, useMe } from '../../store/DemoStore'
import { TileGrid } from '../../components/ui/Card'
import { HeroPanel, LiveClock, LiveFeed, PostureRing, StatTile, greeting, timeAgo, type FeedItem } from '../../components/ui/Immersive'
import { LinkButton } from '../../components/ui/Button'
import { isPastDeadline } from '../../lib/dates'
import { BulletinBanners } from './BulletinBanners'

const pct = (part: number, whole: number) => (whole === 0 ? 100 : Math.round((part / whole) * 100))
const newestFirst = (a: { at: string }, b: { at: string }) => new Date(b.at).getTime() - new Date(a.at).getTime()

export function SecurityConsole() {
  const { state } = useDemo()
  const me = useMe()
  const pendingEmails = state.reports.filter((r) => r.kind === 'email' && r.status === 'Pending Review').length
  const pendingInc = state.reports.filter((r) => r.kind === 'incident' && (r.status === 'Pending Review' || r.status === 'Under Review')).length
  const openCases = state.investigations.filter((c) => c.status !== 'Closed').length
  const pendingArticles = state.articles.filter((a) => a.status === 'Pending Review').length
  const triaged = state.reports.filter((r) => r.status !== 'Pending Review').length

  const feed: (FeedItem & { at: string })[] = [
    ...state.reports.map((r) =>
      r.kind === 'email'
        ? { id: `r-${r.id}`, at: r.submittedAt, icon: Mail, text: `Email reported: ${r.subject}`, meta: `${r.reporter} · ${timeAgo(r.submittedAt)}`, to: '/security/reports', tone: r.scan === 'Malicious' ? ('red' as const) : undefined }
        : { id: `r-${r.id}`, at: r.submittedAt, icon: Phone, text: `${r.incidentType} incident reported`, meta: `${r.reporter} · ${timeAgo(r.submittedAt)}`, to: '/security/incidents' },
    ),
    ...state.blocklist.map((b) => ({ id: `b-${b.domain}`, at: b.blockedAt, icon: Ban, text: `Domain blocked: ${b.domain}`, meta: `${b.blockedBy} · ${timeAgo(b.blockedAt)}`, to: '/security/blocklist' })),
    ...state.scans
      .filter((s) => s.verdict === 'Malicious')
      .map((s) => ({ id: `s-${s.id}`, at: s.at, icon: s.kind === 'Link' ? Link2 : Paperclip, text: `Malicious ${s.kind.toLowerCase()} caught: ${s.target}`, meta: `${s.username} · ${timeAgo(s.at)}`, tone: 'red' as const })),
  ]
    .sort(newestFirst)
    .slice(0, 7)

  return (
    <>
      <BulletinBanners />
      <HeroPanel
        eyebrow={<>Threat operations · <LiveClock /></>}
        title="Security Console"
        subtitle={`${greeting()}, ${me.name.split(' ')[0]}. Signed in as ${me.name}, Cybersecurity Officer.`}
        aside={<PostureRing value={pct(triaged, state.reports.length)} label="Reports triaged" caption="Share of user reports that have been reviewed or classified." />}
      >
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/security/reports">Open report queue</LinkButton>
          <LinkButton to="/security/purge" variant="secondary">Purge emails</LinkButton>
        </div>
      </HeroPanel>
      <div className="pg-stagger mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile index={0} icon={MessageSquareWarning} label="Emails pending review" value={pendingEmails} />
        <StatTile index={1} icon={Siren} label="Open incidents" value={pendingInc} />
        <StatTile index={2} icon={FolderSearch} label="Active investigations" value={openCases} />
        <StatTile index={3} icon={Ban} label="Blocked domains" value={state.blocklist.length} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TileGrid
            columns={2}
            tiles={[
              { to: '/security/reports', label: 'Reported Emails Queue', description: 'Classify emails reported by users.', icon: MessageSquareWarning, badge: pendingEmails },
              { to: '/security/incidents', label: 'Incoming Incidents', description: 'Review phone and text reports.', icon: Siren, badge: pendingInc },
              { to: '/security/investigations', label: 'Investigations', description: 'Track phishing incident cases.', icon: FolderSearch, badge: openCases },
              { to: '/security/purge', label: 'Purge Emails', description: 'Remove malicious emails from inboxes.', icon: Trash2 },
              { to: '/security/blocklist', label: 'Domain Blocklist', description: 'Add or remove blocked domains.', icon: Ban },
              { to: '/phishing-tests', label: 'Phishing Tests', description: 'Create and analyze simulated phishing tests.', icon: Fish },
              { to: '/kb/pending', label: 'Pending Articles', description: 'Approve Knowledge Base submissions.', icon: FileSearch, badge: pendingArticles },
              { to: '/bulletins', label: 'Bulletins and Advisories', description: 'Publish alerts and advisories.', icon: Megaphone },
              { to: '/security/advisories/new', label: 'New Advisory', description: 'Publish a formal security advisory.', icon: ShieldAlert },
            ]}
          />
        </div>
        <LiveFeed title="Threat activity" items={feed} empty="No threat activity yet." />
      </div>
    </>
  )
}

export function TrainingManagement() {
  const { state } = useDemo()
  const me = useMe()
  const overdue = state.assignments.filter((a) => a.status !== 'Completed' && isPastDeadline(a.deadline)).length
  const done = state.assignments.filter((a) => a.status === 'Completed').length
  const rate = pct(done, state.assignments.length)
  const moduleTitle = (id: string) => state.modules.find((m) => m.id === id)?.title ?? 'Training module'

  const feed: FeedItem[] = [
    ...state.assignments.map((a) => ({ at: a.assignedAt, item: { id: `a-${a.id}`, icon: ClipboardCheck, text: `${moduleTitle(a.moduleId)} assigned to ${a.username}`, meta: `${a.assignedBy} · ${timeAgo(a.assignedAt)}`, to: '/training/deadlines' } })),
    ...state.assignments
      .filter((a) => a.completedAt)
      .map((a) => ({ at: a.completedAt as string, item: { id: `c-${a.id}`, icon: GraduationCap, text: `${a.username} completed ${moduleTitle(a.moduleId)}`, meta: timeAgo(a.completedAt as string), tone: 'green' as const } })),
  ]
    .sort(newestFirst)
    .slice(0, 7)
    .map((x) => x.item)

  return (
    <>
      <BulletinBanners />
      <HeroPanel
        eyebrow={<>Training operations · <LiveClock /></>}
        title="Training Management"
        subtitle={`${greeting()}, ${me.name.split(' ')[0]}. Create modules, assign training, and monitor compliance.`}
        aside={<PostureRing value={rate} label="Completion rate" caption="Assignments completed across the organization." />}
      >
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/training/assign">Assign training</LinkButton>
          <LinkButton to="/training/reports" variant="secondary">Compliance report</LinkButton>
        </div>
      </HeroPanel>
      <div className="pg-stagger mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile index={0} icon={FilePlus2} label="Training modules" value={state.modules.length} />
        <StatTile index={1} icon={ClipboardCheck} label="Assignments" value={state.assignments.length} />
        <StatTile index={2} icon={GraduationCap} label="Completion rate" value={`${rate}%`} tone="green" />
        <StatTile index={3} icon={CalendarClock} label="Overdue" value={overdue} tone={overdue ? 'red' : undefined} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TileGrid
            columns={2}
            tiles={[
              { to: '/training/modules/new', label: 'Create Module', description: 'Build a new training module.', icon: FilePlus2 },
              { to: '/training/assign', label: 'Assign Training', description: 'Assign a module to users.', icon: ClipboardCheck },
              { to: '/training/targeted', label: 'Targeted Training', description: 'Assign remedial or security awareness training.', icon: Target },
              { to: '/training/deadlines', label: 'Manage Deadlines', description: 'Change completion deadlines.', icon: CalendarClock },
              { to: '/training/questions', label: 'Question Bank', description: 'Manage quiz questions.', icon: ListChecks },
              { to: '/training/reports', label: 'Compliance Report', description: 'Generate compliance reports.', icon: BarChart3 },
              { to: '/phishing-tests/results', label: 'Phishing Test Results', description: 'Analyze phishing test results.', icon: Fish },
            ]}
          />
        </div>
        <LiveFeed title="Training activity" items={feed} empty="No training activity yet." />
      </div>
    </>
  )
}

export function AdminDashboard() {
  const { state } = useDemo()
  const me = useMe()
  const flagged = state.audit.filter((a) => a.flagged).length
  const active = state.users.filter((u) => u.status === 'Active').length

  const feed: FeedItem[] = [...state.audit]
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
    .slice(0, 7)
    .map((a) => ({
      id: a.id,
      icon: a.result === 'Failure' ? AlertTriangle : a.eventType.toLowerCase().includes('role') ? Users : a.eventType.toLowerCase().includes('lock') ? Lock : ScrollText,
      text: `${a.eventType}: ${a.target}`,
      meta: `${a.actor} · ${timeAgo(a.time)}`,
      to: '/admin/audit',
      tone: a.result === 'Failure' ? ('red' as const) : undefined,
    }))

  return (
    <>
      <BulletinBanners />
      <HeroPanel
        eyebrow={<>Platform oversight · <LiveClock /></>}
        title="Administrator Dashboard"
        subtitle={`${greeting()}, ${me.name.split(' ')[0]}. Manage accounts, policies, and monitor platform activity.`}
        aside={<PostureRing value={pct(active, state.users.length)} label="Accounts active" caption="Accounts that are not locked or deactivated." />}
      >
        <div className="flex flex-wrap gap-2">
          <LinkButton to="/admin/users">Manage users</LinkButton>
          <LinkButton to="/admin/audit" variant="secondary">Review audit log</LinkButton>
        </div>
      </HeroPanel>
      <div className="pg-stagger mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile index={0} icon={Users} label="User accounts" value={state.users.length} />
        <StatTile index={1} icon={Lock} label="Locked or deactivated" value={state.users.length - active} tone="red" />
        <StatTile index={2} icon={Flag} label="Flagged audit entries" value={flagged} />
        <StatTile index={3} icon={Activity} label="Failed logins (all time)" value={state.activity.filter((a) => a.type === 'Failed Login').length} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <TileGrid
            columns={2}
            tiles={[
              { to: '/admin/users', label: 'User Management', description: 'Roles, deactivation, and deletion.', icon: Users },
              { to: '/admin/policies', label: 'Security Policies', description: 'Passwords, lockout, sessions, domains.', icon: Settings2 },
              { to: '/admin/audit', label: 'Audit Log', description: 'Review and export audit entries.', icon: ScrollText },
              { to: '/admin/audit/flagged', label: 'Flagged Audit Entries', description: 'Entries flagged for follow-up.', icon: Flag, badge: flagged },
              { to: '/admin/access-review', label: 'Conduct Access Review', description: 'Review account access.', icon: UserCheck },
              { to: '/admin/activity', label: 'Monitor System Activity Logs', description: 'Spot suspicious activity.', icon: Activity },
            ]}
          />
        </div>
        <LiveFeed title="Recent audit events" items={feed} empty="No audit events yet." />
      </div>
    </>
  )
}
