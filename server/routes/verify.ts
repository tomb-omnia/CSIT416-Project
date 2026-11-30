// UC31 Verify Email Sender. The server applies the mock sender rules against its blocklist and
// stores the result in the user's verification history (unless the save is simulated to fail).

import { Hono } from 'hono'
import type { VerifySenderArgs, VerifySenderResult } from '../../src/api/contracts/verify'
import * as V from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import { verifySender } from '../../src/store/mockRules'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { nextId } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { blocklistTable, verificationsTable } from '../tables'

export function verifyRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  r.post('/sender', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<VerifySenderArgs>(c)
    check(V.verifyEmail(a.email ?? ''), 'email')
    const email = a.email.trim()
    const verdict = verifySender(email, loadItems(db, blocklistTable))
    if (a.save !== false)
      tx(db, () => insertItem(db, verificationsTable, { id: nextId(db, 'verifications', 'id', 'V'), username: me.username, email, result: verdict.result, detail: verdict.detail, at: nowIso() }))
    return c.json<VerifySenderResult>(verdict)
  })

  return r
}
