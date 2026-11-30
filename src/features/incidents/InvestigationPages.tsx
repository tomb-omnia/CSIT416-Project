// UC27 Investigate Phishing Incident: list, new case, case page.
// Follows the team spec (Joshua Draft): select an incident, review details and evidence, record
// findings, update status, submit. Indicators, response actions, and Close Investigation are
// prototype extras kept from the earlier extrapolation.

import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, Lock, Megaphone, Plus, Target, Trash2, X } from 'lucide-react'
import { LoadGate } from '../../components/ui/LoadGate'
import { useDemo } from '../../store/DemoStore'
import { isApiError, useApi } from '../../api'
import { Card, PageHeader } from '../../components/ui/Card'
import { Button, LinkButton } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { DataTable } from '../../components/ui/DataTable'
import { SeverityChip, StatusBadge } from '../../components/ui/StatusBadge'
import { ConfirmDialog, MessageDialog, ValidationSummaryDialog } from '../../components/ui/Dialog'
import { PlainInput, PlainSelect, SelectField, TextArea, TextField } from '../../components/ui/RequirementField'
import { useForm } from '../../components/ui/useForm'
import * as V from '../../lib/validators'
import { fmtDate, fmtDateTime } from '../../lib/dates'
import { FINDINGS_STATUSES, INDICATOR_KINDS, RELATIONS, SEVERITIES } from '../../lib/investigations'
import { defang } from '../../store/mockRules'
import { reportType } from '../email-defense/MyReportsPage'
import type { CaseStatus, Investigation, Report, Severity } from '../../store/types'

/** UC27 step 6: reported email, links, attachments, and other evidence for one linked report. */
function Evidence({ id, r }: { id: string; r: Report | undefined }) {
  if (!r)
    return <Banner tone="warning" title={`Evidence for report ${id} is unavailable.`}>You may continue the investigation with the available information.</Banner>
  if (r.kind === 'email')
    return (
      <div className="rounded-md border border-slate-200 p-3 text-sm">
        <div className="mb-1 font-medium">Report {r.id} · Reported email</div>
        <div>From: <span className="font-mono">{defang(r.sender)}</span></div>
        <div>Subject: {r.subject}</div>
        <div className="mt-1">Automated scan: <StatusBadge status={r.scan} tone={r.scan === 'Clean' ? 'green' : r.scan === 'Malicious' ? 'red' : 'yellow'} /></div>
        {r.status.includes('purged') && <p className="mt-2 text-yellow-800">The original email has been purged from mailboxes. Only the reported copy below is available.</p>}
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 font-mono text-xs">{defang(r.content)}</pre>
      </div>
    )
  return (
    <div className="rounded-md border border-slate-200 p-3 text-sm">
      <div className="mb-1 font-medium">Report {r.id} · {r.incidentType}</div>
      <div>Number: <span className="font-mono">{r.phone ?? 'Unknown/Blocked Number'}</span> · Occurred {fmtDateTime(r.occurredAt)}</div>
      <p className="mt-2 whitespace-pre-wrap text-slate-700">{r.description}</p>
      {r.evidence ? (
        <div className="mt-2 rounded bg-slate-50 p-2 text-xs">Attached evidence: {r.evidence}</div>
      ) : (
        <p className="mt-2 text-yellow-800">No screenshot or recording was provided with this report. Continue with the available information.</p>
      )}
    </div>
  )
}

export function InvestigationListPage() {
  const { state } = useDemo()
  const nav = useNavigate()
  return (
    <>
      <PageHeader
        title="Investigations"
        uc="UC27"
        subtitle="Phishing incident cases linking reports, indicators, and response actions."
        actions={
          <LinkButton to="/security/investigations/new">
            <Plus className="h-4 w-4" /> New Investigation
          </LinkButton>
        }
      />
      <DataTable
        rows={state.investigations}
        rowKey={(c) => c.id}
        onRowClick={(c) => nav(`/security/investigations/${c.id}`)}
        empty="No phishing incidents are available for investigation."
        initialSort={{ key: 'o', dir: 'desc' }}
        columns={[
          { key: 'id', header: 'Case ID', render: (c) => <span className="font-mono text-accent-700">{c.id}</span>, sort: (c) => c.id },
          { key: 't', header: 'Title', render: (c) => c.title, sort: (c) => c.title },
          { key: 's', header: 'Severity', render: (c) => <SeverityChip severity={c.severity} />, sort: (c) => SEVERITIES.indexOf(c.severity) },
          { key: 'st', header: 'Status', render: (c) => <StatusBadge status={c.status} />, sort: (c) => c.status },
          { key: 'r', header: 'Linked reports', render: (c) => c.reportIds.length, sort: (c) => c.reportIds.length },
          { key: 'a', header: 'Assigned officer', render: (c) => c.assignedTo },
          { key: 'o', header: 'Opened', render: (c) => fmtDate(c.openedAt), sort: (c) => c.openedAt },
        ]}
      />
    </>
  )
}

export function NewInvestigationPage() {
  const { state, toast } = useDemo()
  const api = useApi()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const rep = state.reports.find((r) => r.id === params.get('report'))
  const form = useForm({
    title: rep ? (rep.kind === 'email' ? `Phishing email: ${rep.subject}` : `${rep.incidentType} scam reported by ${rep.reporter}`) : '',
    severity: 'Medium' as Severity,
    description: rep ? (rep.kind === 'email' ? `Opened from report ${rep.id}. Sender ${rep.sender}.` : `Opened from report ${rep.id}. ${rep.description}`) : '',
  })
  const errors = { title: V.lengthBetween('Title', form.values.title, 5, 100), description: V.lengthBetween('Description', form.values.description, 20, 1500) }
  const create = async () => {
    if (!form.submit(errors, { title: 'Title', description: 'Description' })) return
    setBusy(true)
    try {
      const { id } = await api.investigations.open({ title: form.values.title, severity: form.values.severity, description: form.values.description, reportId: rep?.id })
      toast(`Investigation ${id} opened.`)
      nav(`/security/investigations/${id}`)
    } catch (e) {
      toast(isApiError(e) ? e.message : 'The investigation could not be opened. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHeader title="New Investigation" uc="UC27" back={{ to: '/security/investigations', label: 'Investigations' }} />
      <Card>
        <div className="max-w-2xl">
          {rep && <Banner tone="info" className="mb-5" title={`Linked report: ${rep.id} (${reportType(rep)})`} />}
          <TextField name="title" label="Title" value={form.values.title} onChange={(e) => form.set('title', e.target.value)} status={form.status('title', errors.title)} base="Enter a title between 5 and 100 characters." error={errors.title} />
          <SelectField name="severity" label="Severity" value={form.values.severity} onChange={(e) => form.set('severity', e.target.value as Severity)} status="neutral" base="">
            {SEVERITIES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </SelectField>
          <TextArea name="description" label="Description" rows={4} value={form.values.description} onChange={(e) => form.set('description', e.target.value)} status={form.status('description', errors.description)} base="Describe the incident in 20 to 1,500 characters." error={errors.description} />
          <Button onClick={create} loading={busy}>Open Investigation</Button>
        </div>
      </Card>
      <ValidationSummaryDialog items={form.summary?.items ?? null} onClose={form.closeSummary} />
    </>
  )
}

export function InvestigationCasePage() {
  const { caseId: id } = useParams()
  const { state, toast, simulate } = useDemo()
  const api = useApi()
  const nav = useNavigate()
  const c = state.investigations.find((x) => x.id === id)
  const [repId, setRepId] = useState('')
  const [repErr, setRepErr] = useState<string | null>(null)
  const [ind, setInd] = useState({ kind: 'Domain' as Investigation['indicators'][number]['kind'], value: '' })
  const [aff, setAff] = useState({ username: '', relation: 'Received' as Investigation['affectedUsers'][number]['relation'] })
  // UC27 steps 8 to 12: record findings, optionally update status, submit.
  const noteForm = useForm({ note: '', status: '' })
  const noteErr = !noteForm.values.note.trim() ? 'Investigation findings are required.' : V.lengthBetween('Findings', noteForm.values.note, 20, 1500)
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const closeForm = useForm({ resolution: '' })
  const resErr = V.lengthBetween('Resolution summary', closeForm.values.resolution, 50, 1500)
  const [closing, setClosing] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)

  if (!c)
    return (
      <>
        <PageHeader title="Investigation" back={{ to: '/security/investigations', label: 'Investigations' }} />
        <Banner tone="error" title="This investigation could not be found." />
      </>
    )
  const closed = c.status === 'Closed'
  // UC27 4A1: identify missing details and still show what is available.
  const missing = [!c.description.trim() && 'description', c.reportIds.length === 0 && 'linked reports', c.affectedUsers.length === 0 && 'affected users'].filter(Boolean) as string[]

  const submitFindings = async () => {
    if (!noteForm.submit({ note: noteErr }, { note: 'Investigation findings' })) return
    setSaving(true)
    const r = await simulate('save')
    setSaving(false)
    if (r !== 'ok') return setSaveFailed(true)
    // UC27 9A1: with no new status selected, the current status is kept.
    const next = noteForm.values.status as CaseStatus | ''
    try {
      await api.investigations.addFindings({ id: c.id, note: noteForm.values.note, status: next })
    } catch (e) {
      if (isApiError(e, 'CONFLICT') || isApiError(e, 'NOT_FOUND')) return toast(e.message, 'error')
      return setSaveFailed(true)
    }
    noteForm.reset({ note: '', status: '' })
    toast('Investigation results saved successfully.')
  }

  /** Run a case action; show its UC message on failure. */
  const act = async (fn: () => Promise<unknown>, onError?: (msg: string) => void) => {
    try {
      await fn()
      return true
    } catch (e) {
      const msg = isApiError(e) ? e.message : 'Unable to save your changes. Please try again.'
      if (onError) onError(msg)
      else toast(msg, 'error')
      return false
    }
  }

  const linkReport = async () => {
    // The data layer repeats these checks; checking here keeps the message under the field.
    const err = V.reportIdSearch(repId)
    if (err) return setRepErr(err)
    if (await act(() => api.investigations.linkReport({ id: c.id, reportId: repId.trim() }), setRepErr)) {
      setRepId('')
      setRepErr(null)
    }
  }
  const firstDomain = c.indicators.find((i) => i.kind === 'Domain')?.value ?? ''
  const firstSender = c.indicators.find((i) => i.kind === 'Sender')?.value ?? ''

  // ASSUMPTION: officers cannot assign training (UC22 belongs to the Training Coordinator),
  // so this action sends a request to Training Coordinators with the users prefilled.
  const requestRemedial = async () => {
    if (await act(() => api.investigations.requestRemedial({ id: c.id }))) toast('Request sent to Training Coordinators.')
  }

  const doClose = async () => {
    setConfirmClose(false)
    if (await act(() => api.investigations.close({ id: c.id, resolution: closeForm.values.resolution }))) {
      setClosing(false)
      toast(`Investigation ${c.id} closed.`)
    }
  }

  const section = 'mb-6'
  return (
    <>
      <PageHeader title={`${c.id}: ${c.title}`} uc="UC27" back={{ to: '/security/investigations', label: 'Investigations' }} subtitle={`Opened ${fmtDateTime(c.openedAt)} · Assigned to ${c.assignedTo}`} actions={<><SeverityChip severity={c.severity} /><StatusBadge status={c.status} /></>} />
      <LoadGate what="incident details">
      {closed && <Banner tone="success" className="mb-6" title="Investigation closed">{c.resolution}</Banner>}
      {!closed && missing.length > 0 && (
        <Banner tone="warning" className="mb-6" title="This incident report is incomplete">
          Missing: {missing.join(', ')}. The available information is shown below.
        </Banner>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div>
          <Card className={section} title="Summary">
            <p className="text-slate-700">{c.description}</p>
            {!closed && (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                {/* Status changes go through "Record investigation findings" below (UC27 steps 8 to 11). */}
                <span>
                  <span className="font-medium">Status:</span> {c.status}{' '}
                  <a href="#findings" onClick={(e) => { e.preventDefault(); document.getElementById('findings')?.scrollIntoView({ behavior: 'smooth' }) }} className="text-accent-700 underline">Update with findings</a>
                </span>
                <label htmlFor="case-sev" className="font-medium">
                  Severity
                </label>
                <PlainSelect id="case-sev" className="w-32" value={c.severity} onChange={(e) => act(() => api.investigations.setSeverity({ id: c.id, severity: e.target.value as Severity }))}>
                  {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
                </PlainSelect>
              </div>
            )}
          </Card>
          <Card className={section} title={`Linked reports (${c.reportIds.length})`}>
            <ul className="mb-3 divide-y text-sm">
              {c.reportIds.map((rid) => {
                const r = state.reports.find((x) => x.id === rid)
                return (
                  <li key={rid} className="flex items-center justify-between py-2">
                    <span>
                      <span className="font-mono">{rid}</span> · {r ? reportType(r) : 'Unknown'} · reported by {r?.reporter}
                    </span>
                    {r && <StatusBadge status={r.status} />}
                  </li>
                )
              })}
              {c.reportIds.length === 0 && <li className="py-2 text-slate-500">No linked reports.</li>}
            </ul>
            {!closed && (
              <div>
                <div className="flex gap-2">
                  <PlainInput aria-label="Report ID to link" placeholder="8-digit Report ID" value={repId} onChange={(e) => { setRepId(e.target.value); setRepErr(null) }} invalid={!!repErr} className="max-w-xs" />
                  <Button variant="secondary" onClick={linkReport}>Link report</Button>
                </div>
                {repErr && <p className="mt-1 text-sm text-red-700">{repErr}</p>}
              </div>
            )}
          </Card>
          <Card className={section} title="Evidence">
            {c.reportIds.length === 0 ? (
              <Banner tone="warning" title="No evidence is available for this incident.">You may continue the investigation with the available information.</Banner>
            ) : (
              <div className="space-y-3">
                {c.reportIds.map((rid) => <Evidence key={rid} id={rid} r={state.reports.find((x) => x.id === rid)} />)}
              </div>
            )}
          </Card>
          <Card className={section} title="Indicators">
            <ul className="mb-3 space-y-1 text-sm">
              {c.indicators.map((i) => (
                <li key={i.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5">
                  <span>
                    <span className="mr-2 text-xs font-semibold uppercase text-slate-500">{i.kind}</span>
                    <span className="font-mono">{i.kind === 'Phone' ? i.value : defang(i.value)}</span>
                  </span>
                  {!closed && (
                    <button aria-label={`Remove ${i.value}`} onClick={() => act(() => api.investigations.removeIndicator({ id: c.id, indicatorId: i.id }))}>
                      <X className="h-4 w-4 text-slate-500" />
                    </button>
                  )}
                </li>
              ))}
              {c.indicators.length === 0 && <li className="text-slate-500">No indicators yet.</li>}
            </ul>
            {!closed && (
              <div className="flex flex-wrap gap-2">
                <PlainSelect aria-label="Indicator type" className="w-32" value={ind.kind} onChange={(e) => setInd({ ...ind, kind: e.target.value as typeof ind.kind })}>
                  {INDICATOR_KINDS.map((k) => <option key={k}>{k}</option>)}
                </PlainSelect>
                <PlainInput aria-label="Indicator value" className="max-w-xs" value={ind.value} onChange={(e) => setInd({ ...ind, value: e.target.value })} />
                <Button variant="secondary" disabled={!ind.value.trim()} onClick={async () => { if (await act(() => api.investigations.addIndicator({ id: c.id, kind: ind.kind, value: ind.value }))) setInd({ ...ind, value: '' }) }}>
                  Add indicator
                </Button>
              </div>
            )}
          </Card>
          <Card className={section} title="Affected users">
            <ul className="mb-3 space-y-1 text-sm">
              {c.affectedUsers.map((u) => (
                <li key={u.username + u.relation} className="flex justify-between rounded bg-slate-50 px-3 py-1.5">
                  <span>{state.users.find((x) => x.username === u.username)?.name ?? u.username}</span>
                  <StatusBadge status={u.relation} tone={u.relation === 'Clicked' ? 'red' : u.relation === 'Reported' ? 'green' : 'neutral'} />
                </li>
              ))}
            </ul>
            {!closed && (
              <div className="flex flex-wrap gap-2">
                <PlainSelect aria-label="User" className="w-56" value={aff.username} onChange={(e) => setAff({ ...aff, username: e.target.value })}>
                  <option value="">Choose a user</option>
                  {state.users.filter((u) => u.role === 'general').map((u) => <option key={u.username} value={u.username}>{u.name}</option>)}
                </PlainSelect>
                <PlainSelect aria-label="Relation" className="w-36" value={aff.relation} onChange={(e) => setAff({ ...aff, relation: e.target.value as typeof aff.relation })}>
                  {RELATIONS.map((k) => <option key={k}>{k}</option>)}
                </PlainSelect>
                <Button variant="secondary" disabled={!aff.username} onClick={async () => { if (await act(() => api.investigations.addAffectedUser({ id: c.id, username: aff.username, relation: aff.relation }))) setAff({ ...aff, username: '' }) }}>
                  Add user
                </Button>
              </div>
            )}
          </Card>
          <Card title="Timeline">
            <ol className="relative mb-4 space-y-4 border-l border-slate-200 pl-5">
              {[...c.timeline].reverse().map((t) => (
                <li key={t.id}>
                  <span className={`absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full ${t.auto ? 'bg-slate-300' : 'bg-accent-600'}`} aria-hidden />
                  <div className="text-xs text-slate-500">
                    {fmtDateTime(t.at)} · {t.by} {t.auto ? '' : '· note'}
                  </div>
                  <div className="text-sm">{t.text}</div>
                </li>
              ))}
            </ol>
            {!closed && (
              <div id="findings">
                <h3 className="mb-3 border-t pt-4 font-semibold">Record investigation findings</h3>
                <TextArea name="note" label="Findings" rows={4} value={noteForm.values.note} onChange={(e) => noteForm.set('note', e.target.value)} status={noteForm.status('note', noteErr)} base="Enter your findings in 20 to 1,500 characters." error={noteErr} counter={{ value: noteForm.values.note.length, max: 1500 }} />
                <SelectField name="status" label="Update status (optional)" value={noteForm.values.status} onChange={(e) => noteForm.set('status', e.target.value)} status="neutral" base="Leave unchanged to keep the current status.">
                  <option value="">Keep current status ({c.status})</option>
                  {FINDINGS_STATUSES.filter((x) => x !== c.status).map((x) => <option key={x}>{x}</option>)}
                </SelectField>
                <div className="flex gap-2">
                  <Button onClick={submitFindings} disabled={saving}>{saving ? 'Saving…' : 'Submit Investigation Results'}</Button>
                  {/* UC27 10A1: cancel discards pending changes and stays on the incident details page. */}
                  <Button variant="ghost" disabled={saving} onClick={() => noteForm.reset({ note: '', status: '' })}>Cancel</Button>
                </div>
              </div>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Actions">
            <div className="grid gap-2">
              <Button variant="secondary" disabled={closed} onClick={() => nav(`/security/purge?${firstSender ? `sender=${encodeURIComponent(firstSender)}` : `domain=${encodeURIComponent(firstDomain)}`}`)}>
                <Trash2 className="h-4 w-4" /> Purge Emails
              </Button>
              <Button variant="secondary" disabled={closed || !firstDomain} onClick={() => nav(`/security/blocklist?add=${encodeURIComponent(firstDomain)}`)}>
                <Ban className="h-4 w-4" /> Block Domain
              </Button>
              <Button variant="secondary" disabled={closed || c.affectedUsers.length === 0} onClick={requestRemedial}>
                <Target className="h-4 w-4" /> Request Remedial Training
              </Button>
              <Button variant="secondary" disabled={closed} onClick={() => nav(`/security/bulletins/new?case=${c.id}`)}>
                <Megaphone className="h-4 w-4" /> Publish Bulletin
              </Button>
            </div>
          </Card>
          {!closed && (
            <Card title="Close investigation">
              {!closing ? (
                <Button variant="danger" className="w-full" onClick={() => setClosing(true)}>
                  <Lock className="h-4 w-4" /> Close Investigation
                </Button>
              ) : (
                <>
                  <TextArea name="resolution" label="Resolution summary" rows={5} value={closeForm.values.resolution} onChange={(e) => closeForm.set('resolution', e.target.value)} status={closeForm.status('resolution', resErr)} base="Summarize the resolution in 50 to 1,500 characters." error={resErr} counter={{ value: closeForm.values.resolution.length, max: 1500 }} />
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setClosing(false)}>Cancel</Button>
                    <Button variant="danger" onClick={() => closeForm.submit({ resolution: resErr }) && setConfirmClose(true)}>Close Investigation</Button>
                  </div>
                </>
              )}
            </Card>
          )}
        </div>
      </div>
      </LoadGate>
      <MessageDialog open={saveFailed} onClose={() => setSaveFailed(false)} onRetry={() => { setSaveFailed(false); submitFindings() }} tone="error" title="Investigation results could not be saved. Please try again." />
      <ValidationSummaryDialog items={noteForm.summary?.items ?? closeForm.summary?.items ?? null} onClose={() => { noteForm.closeSummary(); closeForm.closeSummary() }} />
      <ConfirmDialog open={confirmClose} title="Close investigation" message={`Close ${c.id}? Linked reports will be marked Resolved and reporters notified.`} onCancel={() => setConfirmClose(false)} onConfirm={doClose} />
    </>
  )
}
