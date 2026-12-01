// UC16 Scan Link and UC17 Scan Attachments. Pages call simulate('scan') first (Demo Controls),
// then one of these, which returns the verdict and stores it in Scan History.
// Only the file's name and size are passed, never its contents.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { ScanAttachmentArgs, ScanAttachmentResult, ScanLinkArgs, ScanLinkResult } from './contracts/scans'
import * as V from '../lib/validators'
import { nextSeqId } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { scanFile, scanLink } from '../store/mockRules'
import type { ScanRecord } from '../store/types'

export const scans = {
  scanLink: defineAction<ScanLinkArgs, ScanLinkResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.link(a.url)
      if (err) throw new ApiError('VALIDATION', err, 'link')
      const s = ctx.getState()
      const url = a.url.trim()
      const v = scanLink(url, s.blocklist)
      const rec: ScanRecord = { id: nextSeqId('SC', s.scans.map((x) => x.id)), username: me.username, kind: 'Link', target: url, verdict: v.verdict, detail: v.detail, at: nowIso() }
      ctx.mutate((d) => {
        d.scans.unshift(rec)
      })
      return v
    },
    backend: (a) => apiFetch<ScanLinkResult>('POST', '/api/scans/link', a),
  }),

  scanAttachment: defineAction<ScanAttachmentArgs, ScanAttachmentResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.attachment(a)
      if (err) throw new ApiError('VALIDATION', err, 'file')
      const s = ctx.getState()
      const v = scanFile(a.name)
      const rec: ScanRecord = { id: nextSeqId('SC', s.scans.map((x) => x.id)), username: me.username, kind: 'Attachment', target: a.name, verdict: v.verdict, detail: v.detail, at: nowIso() }
      ctx.mutate((d) => {
        d.scans.unshift(rec)
      })
      return v
    },
    backend: (a) => apiFetch<ScanAttachmentResult>('POST', '/api/scans/attachment', a),
  }),
}
