// UC6 Search Knowledge Base (views, ratings, comments), UC26 Create Knowledge Base Article,
// UC7 Approve Knowledge Base Articles. Mirrors server/routes/kb.ts.

import { defineAction, requireMe } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
import { KB_MESSAGES, type AddCommentArgs, type ArticleIdArgs, type RateArticleArgs, type ReviewArticleArgs, type SaveArticleArgs } from './contracts/kb'
import { articleDraftErrors, articleErrors, EDITABLE_ARTICLE_STATUSES, firstError } from '../lib/contentRules'
import * as V from '../lib/validators'
import { nextSeqId, uid } from '../lib/ids'
import { nowIso } from '../lib/dates'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { Article } from '../store/types'

export const kb = {
  /** UC6: count a view of a published article. No refresh needed. */
  recordView: defineAction<ArticleIdArgs>({
    mock: (ctx, a) => {
      ctx.mutate((d) => {
        const x = d.articles.find((y) => y.id === a.id)
        if (x && x.status === 'Published') x.views += 1
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/kb/articles/view', a)
    },
    refresh: false,
  }),

  /** UC6 7A2: one rating per user. Throws DUPLICATE with the UC message on a second rating. */
  rate: defineAction<RateArticleArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const art = ctx.getState().articles.find((x) => x.id === a.id)
      if (!art || art.status !== 'Published') throw new ApiError('NOT_FOUND', KB_MESSAGES.unavailable)
      if (art.ratings[me.username]) throw new ApiError('DUPLICATE', KB_MESSAGES.alreadyRated)
      ctx.mutate((d) => {
        const x = d.articles.find((y) => y.id === a.id)
        if (x) x.ratings[me.username] = a.rating
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/kb/articles/rate', a)
    },
  }),

  addComment: defineAction<AddCommentArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.comment(a.text)
      if (err) throw new ApiError('VALIDATION', err, 'comment')
      const art = ctx.getState().articles.find((x) => x.id === a.id)
      if (!art || art.status !== 'Published') throw new ApiError('NOT_FOUND', KB_MESSAGES.unavailable)
      const comment = { id: uid('c'), user: me.username, at: nowIso(), text: a.text.trim() }
      ctx.mutate((d) => {
        d.articles.find((y) => y.id === a.id)?.comments.push(comment)
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/kb/articles/comment', a)
    },
  }),

  /** UC26: save a draft or submit for review. Returns the article id. */
  saveArticle: defineAction<SaveArticleArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const fields = { title: a.title, category: a.category, tags: a.tags, summary: a.summary, body: a.body, notes: a.submissionNotes }
      const err = firstError(a.status === 'Draft' ? articleDraftErrors(fields) : articleErrors(fields))
      if (err) throw new ApiError('VALIDATION', err.message, err.field)
      let id = a.id
      if (id) {
        const existing = s.articles.find((x) => x.id === id && x.author === me.username)
        if (!existing) throw new ApiError('NOT_FOUND', KB_MESSAGES.unavailable)
        if (!EDITABLE_ARTICLE_STATUSES.includes(existing.status)) throw new ApiError('CONFLICT', KB_MESSAGES.notEditable(existing.status))
      } else id = nextSeqId('KB', s.articles.map((x) => x.id), 3)
      const at = nowIso()
      const data = { title: a.title.trim(), category: a.category, tags: a.tags, summary: a.summary.trim(), body: a.body, submissionNotes: a.submissionNotes, status: a.status, updatedAt: at, submittedAt: a.status === 'Pending Review' ? at : null }
      const officers = s.users.filter((u) => u.role === 'officer').map((u) => u.username)
      const artId = id
      ctx.mutate((d) => {
        const x = d.articles.find((y) => y.id === artId)
        if (x) Object.assign(x, data)
        else d.articles.push({ id: artId, author: me.username, views: 0, publishedAt: null, ratings: {}, comments: [], ...data } as Article)
        if (a.status === 'Pending Review' && a.notify !== false) pushNotification(d, officers, `New article pending review: "${data.title}"`, '/kb/pending')
      })
      return { id: artId }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/kb/articles/save', a),
  }),

  /** UC7: approve, request revision, or reject a Pending Review article. CONFLICT if already reviewed. */
  review: defineAction<ReviewArticleArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const art = ctx.getState().articles.find((x) => x.id === a.id)
      if (!art) throw new ApiError('NOT_FOUND', KB_MESSAGES.unavailable)
      if (art.status !== 'Pending Review') throw new ApiError('CONFLICT', KB_MESSAGES.alreadyReviewed)
      const at = nowIso()
      const send = a.notify !== false
      ctx.mutate((d) => {
        const x = d.articles.find((y) => y.id === a.id)
        if (!x) return
        if (a.decision === 'approve') {
          Object.assign(x, { status: 'Published', publishedAt: at, updatedAt: at, approvedBy: me.username })
          if (send) pushNotification(d, art.author, `Your article, ${art.title} has been approved and published.`, `/kb/${art.id}`)
          pushAudit(d, me, 'Article Published', art.title)
        } else if (a.decision === 'revise') {
          Object.assign(x, { status: 'Awaiting Revision', review: { annotations: a.annotations, remark: a.remark, by: me.username, at } })
          if (send) pushNotification(d, art.author, `Your article "${art.title}" needs revision.`, `/kb/edit/${art.id}`)
          pushAudit(d, me, 'Article Revision Requested', art.title)
        } else {
          Object.assign(x, { status: 'Rejected', rejection: { comment: a.remark, by: me.username, at } })
          if (send) pushNotification(d, art.author, `Your article "${art.title}" was rejected.${a.remark ? ` Reason: ${a.remark}` : ''}`, '/kb/my-articles')
          pushAudit(d, me, 'Article Rejected', art.title)
        }
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/kb/articles/review', a)
    },
  }),
}
