// UC31 Verify Email Sender. The page calls simulate('verify') and simulate('save') first
// (Demo Controls), then this, which returns the verdict and stores it unless save is false.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { VerifySenderArgs, VerifySenderResult } from './contracts/verify'
import * as V from '../lib/validators'
import { nextSeqId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { verifySender } from '../store/mockRules'
import type { VerificationRecord } from '../store/types'

export const verify = {
  verifySender: defineAction<VerifySenderArgs, VerifySenderResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.verifyEmail(a.email)
      if (err) throw new ApiError('VALIDATION', err, 'email')
      const s = ctx.getState()
      const email = a.email.trim()
      const v = verifySender(email, s.blocklist)
      if (a.save !== false) {
        const rec: VerificationRecord = { id: nextSeqId('V', s.verifications.map((x) => x.id)), username: me.username, email, result: v.result, detail: v.detail, at: nowIso() }
        ctx.mutate((d) => {
          d.verifications.unshift(rec)
        })
      }
      return v
    },
    backend: (a) => apiFetch<VerifySenderResult>('POST', '/api/verify/sender', a),
  }),
}
