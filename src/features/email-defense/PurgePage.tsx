// UC18 Purge Malicious Emails. Search runs over simulated organizational mailboxes (seed data).

import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useDemo } from '../../store/DemoStore'
import { isApiError, useApi } from '../../api'
import { pickFailedIds, purgeCriteriaLabel } from '../../lib/purge'
import { Card, PageHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { RequirementMessage, TextArea } from '../../components/ui/RequirementField'
import { Dialog, MessageDialog, TypeToConfirmDialog, ValidationSummaryDialog } from '../../components/ui/Dialog'
import { DataTable } from '../../components/ui/DataTable'
import { Spinner } from '../../components/ui/Banner'
import * as V from '../../lib/validators'
import { REQ } from '../../lib/validators'
import { endOfDay, fmtDateTime, parseDateInput } from '../../lib/dates'
import type { MailboxEmail } from '../../store/types'

/** Unpurged mailbox emails matching every filled-in criterion. */
function matchMailbox(mailbox: MailboxEmail[], c: { sender: string; domain: string; keyword: string; start: string; end: string }) {
  const s = parseDateInput(c.start)
  const e = parseDateInput(c.end)
  return mailbox.filter((m) => {
    if (m.purged) return false
    if (c.sender && !m.sender.toLowerCase().includes(c.sender.trim().toLowerCase())) return false
    if (c.domain && !m.sender.toLowerCase().endsWith('@' + c.domain.trim().toLowerCase().replace(/^@/, ''))) return false
    if (c.keyword && !m.subject.toLowerCase().includes(c.keyword.trim().toLowerCase())) return false
    const t = new Date(m.receivedAt)
    if (s && t < s) return false
    if (e && t > endOfDay(e)) return false
    return true
  })
}

export default function PurgePage() {
  const { state, simulate, toast } = useDemo()
  const api = useApi()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [c, setC] = useState({ sender: params.get('sender') ?? '', domain: params.get('domain') ?? '', keyword: params.get('keyword') ?? '', start: '', end: '' })
  const [cTouched, setCTouched] = useState(false)
  // Arriving from a report or case with criteria prefilled shows the matches right away.
  const [results, setResults] = useState<MailboxEmail[] | null>(() => ((c.sender || c.domain || c.keyword) && !V.purgeCriteria(c) ? matchMailbox(state.mailbox, c) : null))
  const [selected, setSelected] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [reasonTouched, setReasonTouched] = useState(false)
  const [summary, setSummary] = useState<string[] | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<null | 'none' | 'unavailable' | 'done' | 'partial'>(null)
  const [retryFailed, setRetryFailed] = useState(false)
  const [doneMsg, setDoneMsg] = useState('')
  const [failedIds, setFailedIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  const cErr = V.purgeCriteria(c)
  const reasonErr = V.purgeReason(reason)
  const sel = useMemo(() => (results ?? []).filter((r) => selected.includes(r.id)), [results, selected])
  const totalInboxes = sel.reduce((n, r) => n + r.inboxes, 0)
  const failedInboxes = state.mailbox.filter((m) => failedIds.includes(m.id)).flatMap((m) => m.recipients)

  const search = () => {
    setCTouched(true)
    if (cErr) return
    const out = matchMailbox(state.mailbox, c)
    setResults(out)
    setSelected([])
    if (out.length === 0) setDialog('none')
  }

  const startPurge = () => {
    setReasonTouched(true)
    const fails = [cErr, selected.length ? null : 'Select at least 1 email', reasonErr].filter((x): x is string => !!x)
    if (fails.length) return setSummary(fails)
    setConfirm(true)
  }

  /** Run the purge for `ids`; a partial outcome fails the last one (see pickFailedIds). */
  const runPurge = async (ids: string[]): Promise<'ok' | 'partial' | 'unavailable' | 'error'> => {
    const res = await simulate('purge')
    if (res === 'unavailable') return 'unavailable'
    const failed = res === 'partial' ? pickFailedIds(ids) : []
    try {
      const out = await api.purge.purgeEmails({ ids, failedIds: failed, criteria: purgeCriteriaLabel(c), reason })
      setFailedIds(failed)
      setDoneMsg(`Purge complete. ${out.emails} email(s) were removed from ${out.inboxes} mailbox(es)`)
      return failed.length ? 'partial' : 'ok'
    } catch (e) {
      setError(isApiError(e) ? e.message : 'Purge unsuccessful. Please try again later.')
      return 'error'
    }
  }

  const doPurge = async () => {
    setBusy(true)
    const out = await runPurge(sel.map((x) => x.id))
    setBusy(false)
    setConfirm(false)
    if (out === 'unavailable') return setDialog('unavailable')
    if (out === 'error') return
    setDialog(out === 'partial' ? 'partial' : 'done')
  }

  // UC18 9A1 "Try Again": retry only the emails that failed.
  const retry = async () => {
    setBusy(true)
    const res = await simulate('purge')
    if (res !== 'ok') {
      setBusy(false)
      return setRetryFailed(true)
    }
    try {
      const out = await api.purge.purgeEmails({ ids: failedIds, criteria: purgeCriteriaLabel(c), reason })
      setFailedIds([])
      setDoneMsg(`Purge complete. ${out.emails} email(s) were removed from ${out.inboxes} mailbox(es)`)
      setDialog('done')
    } catch {
      setRetryFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const cStatus = !cTouched ? 'neutral' : cErr ? 'error' : 'ok'
  const inp = (k: keyof typeof c, label: string, type = 'text', ph = '') => (
    <div>
      <label htmlFor={`f-${k}`} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={`f-${k}`}
        type={type}
        placeholder={ph}
        value={c[k]}
        onChange={(e) => {
          setC({ ...c, [k]: e.target.value })
          setCTouched(true)
        }}
        className={`block w-full rounded-md border px-3 py-2 ${cStatus === 'error' ? 'border-red-600' : cStatus === 'ok' ? 'border-green-600' : 'border-slate-300'}`}
      />
    </div>
  )

  return (
    <>
      <PageHeader title="Purge Malicious Emails" subtitle="Find a malicious email across organizational inboxes and remove every copy." />
      <Card title="1. Search criteria">
        <div className="grid gap-4 md:grid-cols-3">
          {inp('sender', 'Sender address', 'text', 'attacker@domain.com')}
          {inp('domain', 'Domain', 'text', 'domain.com')}
          {inp('keyword', 'Subject keyword')}
          {inp('start', 'Received from', 'date')}
          {inp('end', 'Received to', 'date')}
        </div>
        <RequirementMessage status={cStatus} base={REQ.purgeCriteria} error={cErr} />
        <Button className="mt-4" onClick={search}>
          <Search className="h-4 w-4" /> Search
        </Button>
      </Card>

      {results && results.length > 0 && (
        <Card className="mt-6" title="2. Select emails to purge" actions={<Button size="sm" variant="secondary" onClick={() => setSelected(selected.length === results.length ? [] : results.map((r) => r.id))}>{selected.length === results.length ? 'Clear selection' : 'Select All'}</Button>}>
          <DataTable
            rows={results}
            rowKey={(r) => r.id}
            empty=""
            onRowClick={(r) => setSelected((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))}
            selectedKey={null}
            rowClassName={(r) => (selected.includes(r.id) ? 'bg-accent-50' : '')}
            columns={[
              { key: 'chk', header: <span className="sr-only">Select</span>, render: (r) => <input type="checkbox" aria-label={`Select ${r.subject}`} className="h-4 w-4 accent-accent-700" checked={selected.includes(r.id)} readOnly /> },
              { key: 'sender', header: 'Sender', render: (r) => <span className="font-mono text-xs">{r.sender}</span>, sort: (r) => r.sender },
              { key: 'subject', header: 'Subject', render: (r) => r.subject, sort: (r) => r.subject },
              { key: 'date', header: 'Date received', render: (r) => fmtDateTime(r.receivedAt), sort: (r) => r.receivedAt },
              { key: 'inboxes', header: 'Inboxes reached', render: (r) => r.inboxes, sort: (r) => r.inboxes },
            ]}
          />
          <div className="mt-3 flex items-center justify-between">
            <RequirementMessage status={selected.length ? 'ok' : 'neutral'} base={REQ.purgeSelect} />
            <div className="text-sm font-medium">
              {sel.length} email(s) selected · {totalInboxes} inbox(es) affected
            </div>
          </div>
        </Card>
      )}

      {results && results.length > 0 && (
        <Card className="mt-6" title="3. Reason and purge">
          <TextArea name="reason" label="Reason for the purge" rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setReasonTouched(true) }} status={!reasonTouched ? 'neutral' : reasonErr ? 'error' : 'ok'} base={REQ.purgeReason} error={reasonErr} counter={{ value: reason.length, max: 150 }} />
          <Button variant="danger" disabled={selected.length === 0} onClick={startPurge}>
            Purge
          </Button>
        </Card>
      )}

      <ValidationSummaryDialog items={summary} onClose={() => { setSummary(null); document.getElementById(cErr ? 'f-sender' : 'f-reason')?.focus() }} />
      <TypeToConfirmDialog
        open={confirm}
        word="PURGE"
        busy={busy}
        onCancel={() => setConfirm(false)}
        onConfirm={doPurge}
        message={
          <>
            <p>
              This will permanently remove <strong>{sel.length} email(s)</strong> from <strong>{totalInboxes} inbox(es)</strong>.
            </p>
            {busy && <div className="mt-3"><Spinner label="Purging…" /></div>}
          </>
        }
      />
      <MessageDialog open={dialog === 'none'} onClose={() => setDialog(null)} title="No results" message="No matching emails were found" />
      <MessageDialog open={!!error} onClose={() => { setError(null); search() }} tone="error" title="Purge unsuccessful" message={error ?? ''} okLabel="Ok" />
      <MessageDialog open={dialog === 'unavailable'} onClose={() => setDialog(null)} tone="error" title="Purge unsuccessful" message="Purge unsuccessful. The service is currently unavailable. Please try again later." okLabel="Ok" />
      <MessageDialog open={dialog === 'done'} onClose={() => { toast(doneMsg); nav('/security') }} tone="success" title="Purge complete" message={doneMsg} />
      <Dialog
        open={dialog === 'partial'}
        onClose={() => nav('/security')}
        tone="warning"
        title="Purge partially complete"
        footer={
          <>
            <Button variant="secondary" onClick={() => nav('/security')}>
              Close
            </Button>
            <Button onClick={retry} loading={busy}>Try Again</Button>
          </>
        }
      >
        <p>Purge partially complete. The purge failed for the following inboxes: {failedInboxes.join(', ')}</p>
        {retryFailed && <p className="mt-3 font-medium text-red-700">Retry failed. Please try again later.</p>}
      </Dialog>
    </>
  )
}
