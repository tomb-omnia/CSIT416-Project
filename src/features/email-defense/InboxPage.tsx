// DB-backed User Inbox: delivers simulated phishing tests (UC21/UC24), password recovery emails (UC2),
// and suspicious emails that can be reported (UC15) and purged (UC18) in real time.

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ExternalLink, Flag, Inbox as InboxIcon, KeyRound, Mail, MailOpen } from 'lucide-react'
import { useDemo, useMe } from '../../store/DemoStore'
import { isApiError, useApi } from '../../api'
import { Card, EmptyState, PageHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { fmtDateTime } from '../../lib/dates'

export default function InboxPage() {
  const { state, toast, simulate } = useDemo()
  const api = useApi()
  const me = useMe()
  const nav = useNavigate()

  const messages = state.inbox.filter((m) => m.recipient === me.username && !m.purged)
  const [selectedId, setSelectedId] = useState<string | null>(() => messages[0]?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'info'; title: string; body?: string; link?: { to: string; label: string } } | null>(null)

  const selected = messages.find((m) => m.id === selectedId) ?? messages[0] ?? null
  const unreadCount = messages.filter((m) => !m.read).length

  useEffect(() => {
    if (!selected) return
    if (selected.id !== selectedId) setSelectedId(selected.id)
    if (!selected.read) {
      api.inbox.markRead({ id: selected.id }).catch(() => undefined)
    }
  }, [selected, selectedId, api])

  const selectMessage = (id: string) => {
    setSelectedId(id)
    setNotice(null)
  }

  const openLink = async () => {
    if (!selected) return
    setBusy(true)
    try {
      const res = await api.inbox.clickLink({ id: selected.id })
      if (res.testId) {
        nav(`/aware/${res.testId}`)
      } else if (res.resetToken) {
        nav(`/reset/new?email=${encodeURIComponent(res.email ?? me.email)}&token=${encodeURIComponent(res.resetToken)}`)
      }
    } catch (e) {
      toast(isApiError(e) ? e.message : 'Unable to open link.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const reportPhishing = async () => {
    if (!selected) return
    setBusy(true)
    setNotice(null)
    try {
      const notified = (await simulate('notify')) === 'ok'
      const res = await api.inbox.reportEmail({ id: selected.id, notify: notified })
      if (res.simulated) {
        setNotice({
          tone: 'success',
          title: 'Great catch! This was a simulated phishing test.',
          body: 'Your report has been recorded and credited in Phishing Test Results.',
        })
      } else {
        setNotice({
          tone: 'success',
          title: `Report submitted successfully. Your Report ID is ${res.reportId}.`,
          body: 'The email has been sent to the Cybersecurity Officer queue for review.',
          link: { to: '/my-reports', label: 'View My Reports' },
        })
      }
    } catch (e) {
      toast(isApiError(e) ? e.message : 'Unable to report this email.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="My Inbox"
        subtitle={`Organizational mailbox for ${me.email} (${unreadCount} unread)`}
        actions={
          <Link to="/my-reports" className="text-sm font-medium text-accent-700 hover:underline">
            View My Reports
          </Link>
        }
      />

      {notice && (
        <Banner
          tone={notice.tone}
          className="mb-5"
          title={notice.title}
          action={
            notice.link && (
              <Link to={notice.link.to} className="whitespace-nowrap text-sm font-medium underline">
                {notice.link.label}
              </Link>
            )
          }
        >
          {notice.body}
        </Banner>
      )}

      {messages.length === 0 ? (
        <EmptyState>Your inbox is empty. Messages and simulated phishing tests appear here.</EmptyState>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[360px_1fr]">
          <Card className="p-0 overflow-hidden" title={`Messages (${messages.length})`}>
            <ul className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto -m-5 mt-0">
              {messages.map((m) => {
                const active = selected?.id === m.id
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => selectMessage(m.id)}
                      className={`w-full px-5 py-3.5 text-left transition-colors ${
                        active ? 'bg-accent-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 truncate text-sm font-semibold text-slate-900">
                          {!m.read ? (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-accent-600" aria-label="Unread" />
                          ) : (
                            <MailOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                          )}
                          <span className="truncate">{m.fromName}</span>
                        </span>
                        {m.reportedId && <StatusBadge status="Reported" tone="green" />}
                      </div>
                      <div className={`mt-1 truncate text-sm ${m.read ? 'text-slate-600' : 'font-medium text-slate-900'}`}>
                        {m.subject}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">{fmtDateTime(m.receivedAt)}</div>
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>

          {selected && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">{selected.subject}</h2>
                  <div className="mt-1 text-sm text-slate-600">
                    <span className="font-medium text-slate-800">{selected.fromName}</span>{' '}
                    <span className="font-mono text-xs text-slate-500">&lt;{selected.sender}&gt;</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">Received {fmtDateTime(selected.receivedAt)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selected.reportedId ? (
                    <StatusBadge
                      status={selected.reportedId === 'SIMULATED' ? 'Simulation Reported' : `Reported (${selected.reportedId})`}
                      tone="green"
                    />
                  ) : (
                    selected.kind !== 'system' && (
                      <Button variant="danger" onClick={reportPhishing} loading={busy}>
                        <Flag className="h-4 w-4" aria-hidden /> Report Phishing
                      </Button>
                    )
                  )}
                </div>
              </div>

              <div className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-slate-800">{selected.body}</div>

              {(selected.kind === 'phishing_test' || selected.resetToken) && (
                <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {selected.resetToken ? <KeyRound className="h-3.5 w-3.5" aria-hidden /> : <Mail className="h-3.5 w-3.5" aria-hidden />}
                    Embedded link in message
                  </div>
                  <Button onClick={openLink} loading={busy} variant={selected.resetToken ? 'primary' : 'secondary'}>
                    <ExternalLink className="h-4 w-4" aria-hidden />
                    {selected.resetToken ? 'Open recovery link' : 'Open link'}
                  </Button>
                </div>
              )}

              {selected.kind === 'suspicious' && !selected.reportedId && (
                <div className="mt-6 flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <InboxIcon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
                  Look closely at the sender domain before clicking links. Use <strong className="font-medium">Report Phishing</strong> to escalate to the security team.
                </div>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  )
}
