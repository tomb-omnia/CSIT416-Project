// UC1 Register Account, UC2 Reset Password, and UC3 credential verification.
// Login and role switching live in DemoStore because they change the session itself.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { RegisterArgs, RequestResetArgs, RequestResetResult, ResetPasswordArgs, VerifyPasswordArgs } from './contracts/auth'
import * as V from '../lib/validators'
import { nowIso } from '../lib/dates'
import { nextSeqId } from '../lib/ids'
import { pushActivity, pushAudit } from '../store/draftHelpers'

export const auth = {
  register: defineAction<RegisterArgs>({
    mock: (ctx, a) => {
      const s = ctx.getState()
      const username = a.username.trim()
      const email = a.email.trim().toLowerCase()
      const uErr = V.username(username, s.users.map((u) => u.username))
      if (uErr) throw new ApiError(uErr.endsWith('ALREADY IN USE') ? 'DUPLICATE' : 'VALIDATION', uErr, 'username')
      const eErr = V.registrationEmail(email, s.users.map((u) => u.email), s.policies.approvedDomains)
      if (eErr) throw new ApiError(eErr.includes('already in use') ? 'DUPLICATE' : 'VALIDATION', eErr, 'email')
      ctx.mutate((d) => {
        d.users.push({ username, name: username, email, role: 'general', status: 'Active', lastLogin: null, group: 'Unassigned', accessReview: 'Not Reviewed' })
        d.groups.find((g) => g.id === 'G-ALL')?.members.push(username)
        pushAudit(d, null, 'Account Created', username, { newValue: 'General User' })
        pushActivity(d, username, 'Account Created')
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/auth/register', a)
    },
  }),

  /** UC2 step 1: always succeeds (3A2); delivers a recovery email to the user's inbox if matched. */
  requestReset: defineAction<RequestResetArgs, RequestResetResult>({
    mock: (ctx, a) => {
      const email = a.email.trim().toLowerCase()
      const user = ctx.getState().users.find((u) => u.email.toLowerCase() === email)
      if (!user) return { ok: true }
      const token = `mock-reset-${Date.now()}`
      const id = nextSeqId('INB', ctx.getState().inbox.map((m) => m.id), 4)
      ctx.mutate((d) => {
        d.inbox.unshift({
          id,
          recipient: user.username,
          sender: 'no-reply@phishguard.montclair.edu',
          fromName: 'PhishGuard Security',
          subject: 'PhishGuard Account Recovery',
          body: 'Select the recovery link below to choose a new password. This link expires in 30 minutes.',
          receivedAt: nowIso(),
          read: false,
          kind: 'system',
          resetToken: token,
          purged: false,
        })
      })
      return { ok: true, demoToken: token }
    },
    backend: (a) => apiFetch<RequestResetResult>('POST', '/api/auth/request-reset', a),
  }),

  /** UC2 step 2: always succeeds unless a token is invalid; records the reset only when an account matches. */
  resetPassword: defineAction<ResetPasswordArgs>({
    mock: (ctx, a) => {
      const user = ctx.getState().users.find((u) => u.email.toLowerCase() === a.email.trim().toLowerCase())
      if (user) ctx.mutate((d) => pushAudit(d, user, 'Password Reset', user.username))
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/auth/reset', a)
    },
  }),

  /** UC3 credential confirmation. */
  verifyPassword: defineAction<VerifyPasswordArgs>({
    mock: (ctx, a) => {
      requireMe(ctx)
      if (!a.password) throw new ApiError('VALIDATION', 'Password is required.', 'password')
      if (a.password === 'wrong') throw new ApiError('VALIDATION', 'Incorrect password. Please try again.', 'password')
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/auth/verify-password', a)
    },
  }),
}
