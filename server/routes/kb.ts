// UC6 Search Knowledge Base (views, ratings, comments), UC26 Create Knowledge Base Article,
// UC7 Approve Knowledge Base Articles.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import { KB_MESSAGES, type AddCommentArgs, type ArticleIdArgs, type RateArticleArgs, type ReviewArticleArgs, type SaveArticleArgs } from '../../src/api/contracts/kb'
import { articleDraftErrors, articleErrors, EDITABLE_ARTICLE_STATUSES, firstError, KB_CATEGORIES } from '../../src/lib/contentRules'
import * as V from '../../src/lib/validators'
import { nowIso } from '../../src/lib/dates'
import { uid } from '../../src/lib/ids'
import type { Article, User } from '../../src/store/types'
import { requireRole, requireUser, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { badRequest, conflict, duplicate, notFound } from '../lib/errors'
import { nextId, notify, usernamesWithRole, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems, updateItem } from '../tables/define'
import { articlesTable } from '../tables'

/** Same visibility rule as the article page: published, your own, or an officer reviewing it. */
const canSee = (a: Article, me: User) => a.status === 'Published' || a.author === me.username || me.role === 'officer' || me.role === 'admin'

export function kbRoutes(db: DB) {
  const r = new Hono<AppEnv>()
  const find = (id: string) => loadItems(db, articlesTable, 'id = ?', id)[0]

  // UC6: count a view of a published article.
  r.post('/articles/view', async (c) => {
    requireUser(c.var.viewer)
    const a = await body<ArticleIdArgs>(c)
    tx(db, () => db.prepare("UPDATE articles SET views = views + 1 WHERE id = ? AND status = 'Published'").run(a.id))
    return c.json({ ok: true })
  })

  // UC6 7A2: one rating per user, enforced by the article_ratings primary key.
  r.post('/articles/rate', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<RateArticleArgs>(c)
    if (a.rating !== 'yes' && a.rating !== 'no') throw badRequest('Choose Yes or No.', 'rating')
    tx(db, () => {
      const art = find(a.id)
      if (!art || art.status !== 'Published') throw notFound(KB_MESSAGES.unavailable)
      if (art.ratings[me.username]) throw duplicate(KB_MESSAGES.alreadyRated)
      db.prepare('INSERT INTO article_ratings (article_id, username, rating) VALUES (?, ?, ?)').run(a.id, me.username, a.rating)
    })
    return c.json({ ok: true })
  })

  // UC6: post a comment (1 to 1,000 characters, blacklist check).
  r.post('/articles/comment', async (c) => {
    const me = requireUser(c.var.viewer)
    const a = await body<AddCommentArgs>(c)
    check(V.comment(a.text ?? ''), 'comment')
    tx(db, () => {
      const art = find(a.id)
      if (!art || art.status !== 'Published') throw notFound(KB_MESSAGES.unavailable)
      const comments = [...art.comments, { id: uid('c'), user: me.username, at: nowIso(), text: a.text.trim() }]
      updateItem(db, articlesTable, 'id', a.id, { comments })
    })
    return c.json({ ok: true })
  })

  // UC26: save a draft or submit for review (create, or update your own editable article).
  r.post('/articles/save', async (c) => {
    const me = requireRole(c.var.viewer, 'general', 'trainer', 'officer')
    const a = await body<SaveArticleArgs>(c)
    if (a.status !== 'Draft' && a.status !== 'Pending Review') throw badRequest('Unknown article status.', 'status')
    const fields = { title: a.title ?? '', category: a.category ?? '', tags: a.tags ?? [], summary: a.summary ?? '', body: a.body ?? '', notes: a.submissionNotes ?? '' }
    const err = firstError(a.status === 'Draft' ? articleDraftErrors(fields) : articleErrors(fields))
    if (err) throw badRequest(err.message, err.field)
    if (fields.category && !KB_CATEGORIES.includes(fields.category)) throw badRequest('Select a category.', 'category')
    const id = tx(db, () => {
      const at = nowIso()
      const data = {
        title: fields.title.trim(),
        category: fields.category,
        tags: fields.tags,
        summary: fields.summary.trim(),
        body: fields.body,
        submissionNotes: fields.notes,
        status: a.status,
        updatedAt: at,
        submittedAt: a.status === 'Pending Review' ? at : null,
      }
      let id = a.id
      if (id) {
        const existing = find(id)
        if (!existing || existing.author !== me.username) throw notFound(KB_MESSAGES.unavailable)
        if (!EDITABLE_ARTICLE_STATUSES.includes(existing.status)) throw conflict(KB_MESSAGES.notEditable(existing.status))
        updateItem(db, articlesTable, 'id', id, data)
      } else {
        id = nextId(db, 'articles', 'id', 'KB', 3)
        insertItem(db, articlesTable, { id, author: me.username, views: 0, publishedAt: null, ratings: {}, comments: [], ...data })
      }
      if (a.status === 'Pending Review' && a.notify !== false) notify(db, usernamesWithRole(db, 'officer'), `New article pending review: "${data.title}"`, '/kb/pending')
      return id
    })
    return c.json<Created>({ id })
  })

  // UC7: approve, request revision, or reject. The conditional UPDATE on 'Pending Review' turns a
  // second officer's decision into a conflict.
  r.post('/articles/review', async (c) => {
    const me = requireRole(c.var.viewer, 'officer')
    const a = await body<ReviewArticleArgs>(c)
    const remark = a.remark ?? ''
    if (remark.length > 5000) throw badRequest('Remarks must not exceed 5,000 characters.', 'remark')
    if (!['approve', 'revise', 'reject'].includes(a.decision)) throw badRequest('Choose Approve, Request Revision, or Reject.', 'decision')
    tx(db, () => {
      const art = find(a.id)
      if (!art || !canSee(art, me)) throw notFound(KB_MESSAGES.unavailable)
      const at = nowIso()
      let changed: number
      if (a.decision === 'approve')
        changed = Number(db.prepare("UPDATE articles SET status = 'Published', published_at = ?, updated_at = ?, approved_by = ? WHERE id = ? AND status = 'Pending Review'").run(at, at, me.username, a.id).changes)
      else if (a.decision === 'revise')
        changed = Number(
          db.prepare("UPDATE articles SET status = 'Awaiting Revision', review = ? WHERE id = ? AND status = 'Pending Review'").run(JSON.stringify({ annotations: a.annotations ?? [], remark, by: me.username, at }), a.id).changes,
        )
      else changed = Number(db.prepare("UPDATE articles SET status = 'Rejected', rejection = ? WHERE id = ? AND status = 'Pending Review'").run(JSON.stringify({ comment: remark, by: me.username, at }), a.id).changes)
      if (!changed) throw conflict(KB_MESSAGES.alreadyReviewed)
      const send = a.notify !== false
      if (a.decision === 'approve') {
        if (send) notify(db, art.author, `Your article, ${art.title} has been approved and published.`, `/kb/${art.id}`)
        writeAudit(db, me, 'Article Published', art.title)
      } else if (a.decision === 'revise') {
        if (send) notify(db, art.author, `Your article "${art.title}" needs revision.`, `/kb/edit/${art.id}`)
        writeAudit(db, me, 'Article Revision Requested', art.title)
      } else {
        if (send) notify(db, art.author, `Your article "${art.title}" was rejected.${remark ? ` Reason: ${remark}` : ''}`, '/kb/my-articles')
        writeAudit(db, me, 'Article Rejected', art.title)
      }
    })
    return c.json({ ok: true })
  })

  return r
}
