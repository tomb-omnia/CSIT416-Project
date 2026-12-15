// UC2 Reset Password: step 1 (request recovery link) and step 2 (/reset/new, choose new password).

import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Inbox, MailCheck } from 'lucide-react'
import { useDemo } from '../../store/DemoStore'
import { isApiError, useApi } from '../../api'
import * as V from '../../lib/validators'
import { REQ } from '../../lib/validators'
import { useForm } from '../../components/ui/useForm'
import { TextField } from '../../components/ui/RequirementField'
import { ValidationSummaryDialog } from '../../components/ui/Dialog'
import { Button } from '../../components/ui/Button'
import { Banner } from '../../components/ui/Banner'
import { AuthLayout } from './AuthLayout'

export function ResetRequestPage() {
  const { toast } = useDemo()
  const api = useApi()
  const nav = useNavigate()
  const form = useForm({ email: '' })
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [demoToken, setDemoToken] = useState<string | undefined>(undefined)
  const [cooldown, setCooldown] = useState(0)
  const [busy, setBusy] = useState(false)
  const err = V.recoverEmail(form.values.email)

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const sendRecovery = async (email: string) => {
    setBusy(true)
    try {
      const res = await api.auth.requestReset({ email })
      setDemoToken(res.demoToken)
      setSentTo(email)
      setCooldown(45)
    } catch {
      toast('Unable to process the recovery request. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.submit({ email: err }, { email: 'Organizational Email' })) return
    // 4A2: always report success, whether or not an account matches (security behavior).
    await sendRecovery(form.values.email.trim())
  }

  const resetHref = sentTo
    ? `/reset/new?email=${encodeURIComponent(sentTo)}${demoToken ? `&token=${encodeURIComponent(demoToken)}` : ''}`
    : '/reset/new'

  return (
    <AuthLayout title="Reset Password" subtitle="We will send a recovery link to your organizational email.">
      {!sentTo ? (
        <form onSubmit={submit} noValidate>
          <TextField name="email" label="Organizational Email" type="email" value={form.values.email} onChange={(e) => form.set('email', e.target.value)} status={form.status('email', err)} base={REQ.recoverEmail} error={err} />
          <Button type="submit" className="w-full" disabled={busy}>
            Recover Account
          </Button>
        </form>
      ) : (
        <div className="space-y-5">
          <Banner tone="success" title="Email sent!">
            If an active account uses {sentTo}, a recovery link is on its way.
          </Banner>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Inbox className="h-4 w-4" aria-hidden /> Check your inbox
            </div>
            <div className="rounded-md border border-slate-200 bg-white p-3 text-sm">
              <div className="font-medium">PhishGuard Account Recovery</div>
              <div className="text-slate-500">To: {sentTo}</div>
              <p className="mt-2">Select the link below to choose a new password. This link expires in 30 minutes.</p>
              <Button className="mt-3" onClick={() => nav(resetHref)}>
                <MailCheck className="h-4 w-4" aria-hidden /> Open recovery link
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm text-slate-600">Did not receive it?</span>
            <Button
              variant="secondary"
              disabled={cooldown > 0 || busy}
              onClick={() => {
                sendRecovery(sentTo).then(() => toast('Email sent!')).catch(() => undefined)
              }}
            >
              {cooldown > 0 ? `Resend Link (${cooldown}s)` : 'Resend Link'}
            </Button>
          </div>
        </div>
      )}
      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="text-accent-700 hover:underline">
          Back to login
        </Link>
      </p>
    </AuthLayout>
  )
}

export function ResetNewPasswordPage() {
  const { state, toast } = useDemo()
  const api = useApi()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const form = useForm({ password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState<string | null>(null)
  const minPw = Math.max(10, state.policies.minPasswordLength)
  const errors = { password: V.password(form.values.password, minPw), confirm: V.confirmPassword(form.values.confirm, form.values.password) }
  const email = params.get('email') ?? ''
  const token = params.get('token') ?? undefined

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.submit(errors, { password: 'New Password', confirm: 'Confirm Password' })) return
    setBusy(true)
    setServerErr(null)
    try {
      await api.auth.resetPassword({
        email,
        password: form.values.password,
        passwordLength: form.values.password.length,
        token,
      })
      nav('/login', { state: { flash: 'Password Reset Successful.' } })
    } catch (ex) {
      if (isApiError(ex, 'VALIDATION')) setServerErr(ex.message)
      else toast('Unable to reset the password. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="Choose a New Password" subtitle={email ? `Resetting the password for ${email}.` : undefined}>
      {serverErr && <Banner tone="error" className="mb-4" title={serverErr} />}
      <form onSubmit={submit} noValidate>
        <TextField name="password" label="New Password" type="password" autoComplete="new-password" value={form.values.password} onChange={(e) => form.set('password', e.target.value)} status={form.status('password', errors.password)} base={REQ.password(minPw)} error={errors.password} />
        <TextField name="confirm" label="Confirm Password" type="password" autoComplete="new-password" value={form.values.confirm} onChange={(e) => form.set('confirm', e.target.value)} status={form.status('confirm', errors.confirm)} base={REQ.confirm} error={errors.confirm} />
        <Button type="submit" className="w-full" disabled={busy}>
          Reset Password
        </Button>
      </form>
      <ValidationSummaryDialog items={form.summary?.items ?? null} onClose={form.closeSummary} />
    </AuthLayout>
  )
}
