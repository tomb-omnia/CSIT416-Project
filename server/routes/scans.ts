// UC16 Scan Link and UC17 Scan Attachments. The server applies the deterministic mock rules
// (src/store/mockRules.ts) against its own blocklist and stores the scan in the user's history.
// Only a file's name and size are ever received, never its contents (CLAUDE.md Section 3.1).

import { Hono } from 'hono'
import type { ScanAttachmentArgs, ScanAttachmentResult, ScanLinkArgs, ScanLinkResult } from '../../src/api/contracts/scans'
import * as V from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import { scanFile, scanLink } from '../../src/store/mockRules'
import type { ScanRecord } from '../../src/store/types'
import { requireRole, requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { nextId } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems } from '../tables/define'
import { blocklistTable, scansTable } from '../tables'

export function scansRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  const record = (rec: Omit<ScanRecord, 'id' | 'at'>) => insertItem(db, scansTable, { id: nextId(db, 'scans', 'id', 'SC'), at: nowIso(), ...rec })

  r.post('/link', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<ScanLinkArgs>(c)
    check(V.link(a.url ?? ''), 'link')
    const url = a.url.trim()
    const verdict = tx(db, () => {
      const v = scanLink(url, loadItems(db, blocklistTable))
      record({ username: me.username, kind: 'Link', target: url, verdict: v.verdict, detail: v.detail })
      return v
    })
    return c.json<ScanLinkResult>(verdict)
  })

  r.post('/attachment', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<ScanAttachmentArgs>(c)
    check(V.attachment({ name: String(a.name ?? ''), size: Number(a.size) || 0 }), 'file')
    const verdict = tx(db, () => {
      const v = scanFile(a.name)
      record({ username: me.username, kind: 'Attachment', target: a.name, verdict: v.verdict, detail: v.detail })
      return v
    })
    return c.json<ScanAttachmentResult>(verdict)
  })

  return r
}
