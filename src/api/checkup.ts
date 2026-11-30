// UC32 Complete Personal Security Checkup. Score and recommendations come from src/lib/checkup.ts
// (recomputed on the server in full mode).

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { CheckupResultOut, SubmitCheckupArgs } from './contracts/checkup'
import { CHECKUP_INCOMPLETE, missingCheckupAnswers, scoreCheckup } from '../lib/checkup'
import { nextSeqId } from '../lib/ids'
import { nowIso } from '../lib/dates'

export const checkup = {
  submit: defineAction<SubmitCheckupArgs, CheckupResultOut>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (missingCheckupAnswers(a.answers).length) throw new ApiError('VALIDATION', CHECKUP_INCOMPLETE)
      const { score, recommendations } = scoreCheckup(a.answers)
      const id = nextSeqId('CHK', ctx.getState().checkups.map((c) => c.id), 1)
      const at = nowIso()
      ctx.mutate((d) => {
        d.checkups.unshift({ id, username: me.username, at, score, answers: { ...a.answers }, recommendations })
      })
      return { id, score, recommendations }
    },
    backend: (a) => apiFetch<CheckupResultOut>('POST', '/api/checkup/submit', a),
  }),
}
