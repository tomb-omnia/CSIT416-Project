// UC1 Register Account and UC2 Reset Password. Login and role switching live in DemoStore
// because they change the session itself.

import { defineAction } from './action'
import { ApiError, apiFetch } from './client'
import type { RegisterArgs, ResetPasswordArgs } from './contracts/auth'
import * as V from '../lib/validators'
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

  /** UC2: always succeeds (3A2); records the reset only when an account matches. */
  resetPassword: defineAction<ResetPasswordArgs>({
    mock: (ctx, a) => {
      const user = ctx.getState().users.find((u) => u.email.toLowerCase() === a.email.trim().toLowerCase())
      if (user) ctx.mutate((d) => pushAudit(d, user, 'Password Reset', user.username))
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/auth/reset', a)
    },
  }),
}
