// Tables for the knowledge base, bulletins, advisories, and the scan / verify tools (agent D area).

import type { Advisory, Article } from '../../src/store/types'
import type { DB } from '../db'
import { defineTable } from './define'
import { anyUser, hasRole, ownOr } from './visibility'

export const articlesTable = defineTable({
  collection: 'articles',
  table: 'articles',
  order: 'append',
  cols: {
    id: { kind: 'text' },
    title: { kind: 'text' },
    category: { kind: 'text' },
    tags: { kind: 'json' },
    summary: { kind: 'text' },
    body: { kind: 'text' },
    author: { kind: 'text' },
    status: { kind: 'text' },
    submittedAt: { kind: 'text' },
    updatedAt: { kind: 'text' },
    publishedAt: { kind: 'text' },
    views: { kind: 'int' },
    submissionNotes: { kind: 'text' },
    comments: { kind: 'json' },
    review: { kind: 'json', opt: true },
    rejection: { kind: 'json', opt: true },
    approvedBy: { kind: 'text', opt: true },
  },
  insertChildren: (db: DB, a: Article) => {
    const st = db.prepare('INSERT INTO article_ratings (article_id, username, rating) VALUES (?, ?, ?)')
    for (const [user, rating] of Object.entries(a.ratings)) st.run(a.id, user, rating)
  },
  loadChildren: (db: DB, items: Article[]) => {
    const rows = db.prepare('SELECT article_id, username, rating FROM article_ratings ORDER BY rowid').all() as { article_id: string; username: string; rating: 'yes' | 'no' }[]
    const byId = new Map(items.map((a) => [a.id, a]))
    for (const a of items) a.ratings = {}
    for (const r of rows) {
      const a = byId.get(r.article_id)
      if (a) a.ratings[r.username] = r.rating
    }
  },
  // Published articles for everyone; your own in any status; officers also see everything
  // submitted for review (UC7). Drafts stay private to their author.
  visible: (items, viewer) => {
    if (!viewer) return []
    if (viewer.role === 'admin') return items
    return items.filter((a) => a.status === 'Published' || a.author === viewer.username || (viewer.role === 'officer' && a.status !== 'Draft'))
  },
})

export const bulletinsTable = defineTable({
  collection: 'bulletins',
  table: 'bulletins',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    headline: { kind: 'text' },
    threatType: { kind: 'text' },
    lookFor: { kind: 'text' },
    whatToDo: { kind: 'text' },
    sampleSender: { kind: 'text' },
    sampleSubject: { kind: 'text' },
    sampleLink: { kind: 'text' },
    expiresAt: { kind: 'text' },
    banner: { kind: 'bool' },
    publishedAt: { kind: 'text' },
    publishedBy: { kind: 'text' },
    retired: { kind: 'bool' },
    draft: { kind: 'bool', opt: true },
  },
  visible: (items, viewer) => (!viewer ? [] : hasRole(viewer, 'officer', 'admin') ? items : items.filter((b) => !b.draft)),
})

export const advisoriesTable = defineTable({
  collection: 'advisories',
  table: 'advisories',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    title: { kind: 'text' },
    severity: { kind: 'text' },
    audience: { kind: 'json' },
    summary: { kind: 'text' },
    details: { kind: 'text' },
    actions: { kind: 'json' },
    references: { kind: 'json', col: 'reference_links' },
    effectiveDate: { kind: 'text' },
    status: { kind: 'text' },
    requireAck: { kind: 'bool' },
    publishedAt: { kind: 'text' },
    author: { kind: 'text' },
  },
  insertChildren: (db: DB, a: Advisory) => {
    const st = db.prepare('INSERT INTO advisory_acks (advisory_id, username) VALUES (?, ?)')
    for (const u of a.acks) st.run(a.id, u)
  },
  loadChildren: (db: DB, items: Advisory[]) => {
    const rows = db.prepare('SELECT advisory_id, username FROM advisory_acks ORDER BY rowid').all() as { advisory_id: string; username: string }[]
    const byId = new Map(items.map((a) => [a.id, a]))
    for (const a of items) a.acks = []
    for (const r of rows) byId.get(r.advisory_id)?.acks.push(r.username)
  },
  visible: (items, viewer) => (!viewer ? [] : hasRole(viewer, 'officer', 'admin') ? items : items.filter((a) => a.status === 'Published')),
})

export const scansTable = defineTable({
  collection: 'scans',
  table: 'scans',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    kind: { kind: 'text' },
    target: { kind: 'text' },
    verdict: { kind: 'text' },
    detail: { kind: 'text' },
    at: { kind: 'text' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (s) => s.username),
})

export const verificationsTable = defineTable({
  collection: 'verifications',
  table: 'verifications',
  order: 'prepend',
  cols: {
    id: { kind: 'text' },
    username: { kind: 'text' },
    email: { kind: 'text' },
    result: { kind: 'text' },
    detail: { kind: 'text' },
    at: { kind: 'text' },
  },
  visible: (items, viewer) => ownOr(items, viewer, (v) => v.username),
})

export const blocklistTable = defineTable({
  collection: 'blocklist',
  table: 'blocklist',
  order: 'prepend',
  cols: {
    domain: { kind: 'text' },
    reason: { kind: 'text' },
    blockedAt: { kind: 'text' },
    blockedBy: { kind: 'text' },
  },
  // Scan and verify screens (UC15 to UC17, UC31) read it for every logged-in user.
  visible: anyUser,
})
