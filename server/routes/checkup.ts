// UC32 Complete Personal Security Checkup. The server recomputes the score and recommendations
// from the answers with src/lib/checkup.ts; it never trusts a score sent by the browser.

import { Hono } from 'hono'
import type { CheckupResultOut, SubmitCheckupArgs } from '../../src/api/contracts/checkup'
import { CHECKUP_INCOMPLETE, missingCheckupAnswers, scoreCheckup } from '../../src/lib/checkup'
import { nowIso } from '../../src/lib/dates'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest } from '../lib/errors'
import { nextId } from '../lib/effects'
import { body } from '../lib/http'
import { insertItem } from '../tables/define'
import { checkupsTable } from '../tables'

export function checkupRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/submit', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<SubmitCheckupArgs>(c)
    const answers = a.answers && typeof a.answers === 'object' ? a.answers : {}
    if (missingCheckupAnswers(answers).length) throw badRequest(CHECKUP_INCOMPLETE)
    const { score, recommendations } = scoreCheckup(answers)
    const id = tx(db, () => {
      const id = nextId(db, 'checkups', 'id', 'CHK', 1)
      insertItem(db, checkupsTable, { id, username: me.username, at: nowIso(), score, answers, recommendations })
      return id
    })
    return c.json<CheckupResultOut>({ id, score, recommendations })
  })

  return r
}
