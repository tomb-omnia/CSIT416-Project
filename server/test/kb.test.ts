// UC6 views / ratings / comments, UC26 save and submit, UC7 approve / revise / reject.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KB_MESSAGES } from '../../src/api/contracts/kb'
import { AS, setup } from './helpers'

const article = {
  title: 'Spotting fake invoices',
  category: 'Phishing',
  tags: ['invoices', 'email'],
  summary: 'How to tell a fake invoice email from a real one.',
  body: 'Fake invoices arrive from lookalike domains, push urgency, and attach files with double extensions. Check the sender and call the vendor using a known number before paying anything.',
  submissionNotes: '',
}

test('UC6 view counter only counts published articles', async () => {
  const { post, db } = await setup()
  const views = (id: string) => (db.prepare('SELECT views FROM articles WHERE id = ?').get(id) as { views: number }).views
  const before = views('KB-101')
  await post('/api/kb/articles/view', AS.general, { id: 'KB-101' })
  assert.equal(views('KB-101'), before + 1)
  await post('/api/kb/articles/view', AS.general, { id: 'KB-106' }) // Pending Review
  assert.equal(views('KB-106'), 0)
})

test('UC6 7A2: one rating per user', async () => {
  const { post, state } = await setup()
  assert.equal((await post('/api/kb/articles/rate', AS.general, { id: 'KB-101', rating: 'yes' })).status, 200)
  const again = await post('/api/kb/articles/rate', AS.general, { id: 'KB-101', rating: 'no' })
  assert.equal(again.json.error?.code, 'DUPLICATE')
  assert.equal(again.json.error?.message, KB_MESSAGES.alreadyRated)
  assert.equal((await state(AS.general)).articles.find((a) => a.id === 'KB-101')?.ratings[AS.general], 'yes')
  assert.equal((await post('/api/kb/articles/rate', AS.general, { id: 'KB-106', rating: 'yes' })).status, 404)
})

test('UC6 comments: posted, blank and blacklisted rejected', async () => {
  const { post, state } = await setup()
  assert.equal((await post('/api/kb/articles/comment', AS.trainer, { id: 'KB-102', text: '  Very helpful, thanks!  ' })).status, 200)
  const a = (await state(AS.trainer)).articles.find((x) => x.id === 'KB-102')
  assert.equal(a?.comments.at(-1)?.text, 'Very helpful, thanks!')
  assert.equal((await post('/api/kb/articles/comment', AS.trainer, { id: 'KB-102', text: '   ' })).json.error?.code, 'VALIDATION')
  const bad = await post('/api/kb/articles/comment', AS.trainer, { id: 'KB-102', text: 'what the heck' })
  assert.equal(bad.json.error?.field, 'comment')
})

test('UC26 draft then submit: new id, Pending Review, officers notified', async () => {
  const { post, state, count } = await setup()
  const draft = await post<{ id: string }>('/api/kb/articles/save', AS.general, { title: 'Draft only', category: '', tags: [], summary: '', body: '', submissionNotes: '', status: 'Draft' })
  assert.equal(draft.status, 200)
  assert.equal(draft.json.id, 'KB-109')
  const sub = await post<{ id: string }>('/api/kb/articles/save', AS.general, { ...article, id: draft.json.id, status: 'Pending Review' })
  assert.equal(sub.json.id, 'KB-109')
  const mine = (await state(AS.general)).articles.find((a) => a.id === 'KB-109')
  assert.equal(mine?.status, 'Pending Review')
  assert.ok(mine?.submittedAt)
  assert.ok((await state(AS.officer)).articles.some((a) => a.id === 'KB-109'), 'in the UC7 queue')
  assert.equal(count('notifications WHERE text = ?', `New article pending review: "${article.title}"`), 2)
})

test('UC26 rules: full validation on submit, author-only, not editable once pending', async () => {
  const { post } = await setup()
  const short = await post('/api/kb/articles/save', AS.general, { ...article, body: 'too short', status: 'Pending Review' })
  assert.equal(short.json.error?.field, 'body')
  // KB-107 belongs to ctorres and is Pending Review.
  assert.equal((await post('/api/kb/articles/save', AS.general, { ...article, id: 'KB-107', status: 'Draft' })).status, 404)
  const locked = await post('/api/kb/articles/save', 'ctorres', { ...article, id: 'KB-107', status: 'Draft' })
  assert.equal(locked.json.error?.code, 'CONFLICT')
  assert.equal(locked.json.error?.message, KB_MESSAGES.notEditable('Pending Review'))
  assert.equal((await post('/api/kb/articles/save', AS.admin, { ...article, status: 'Draft' })).status, 403)
})

test('UC26 revision loop: Awaiting Revision article can be resubmitted', async () => {
  const { post, state } = await setup()
  const r = await post('/api/kb/articles/save', AS.general, { ...article, id: 'KB-108', status: 'Pending Review' })
  assert.equal(r.status, 200)
  assert.equal((await state(AS.general)).articles.find((a) => a.id === 'KB-108')?.status, 'Pending Review')
})

test('UC7 approve: published, author notified, audited; second decision conflicts', async () => {
  const { post, state, count } = await setup()
  assert.equal((await post('/api/kb/articles/review', AS.officer, { id: 'KB-106', decision: 'approve', annotations: [], remark: '' })).status, 200)
  const a = (await state(AS.general)).articles.find((x) => x.id === 'KB-106')
  assert.equal(a?.status, 'Published')
  assert.equal(a?.approvedBy, AS.officer)
  assert.equal(count("notifications WHERE recipient = 'tnguyen' AND text LIKE 'Your article, Recognizing Voice Phishing Calls has been approved%'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Article Published'"), 1)
  const again = await post('/api/kb/articles/review', 'sbello', { id: 'KB-106', decision: 'reject', annotations: [], remark: 'no' })
  assert.equal(again.json.error?.code, 'CONFLICT')
  assert.equal(again.json.error?.message, KB_MESSAGES.alreadyReviewed)
})

test('UC7 request revision and reject store the review', async () => {
  const { post, state } = await setup()
  const annotations = [{ id: 'an-1', text: 'VPN', kind: 'highlight', note: 'Link the VPN guide.' }]
  await post('/api/kb/articles/review', AS.officer, { id: 'KB-107', decision: 'revise', annotations, remark: 'Add the VPN link.' })
  const s = await state('ctorres')
  const a = s.articles.find((x) => x.id === 'KB-107')
  assert.equal(a?.status, 'Awaiting Revision')
  assert.deepEqual(a?.review?.annotations, annotations)
  assert.ok(s.notifications.some((n) => n.link === '/kb/edit/KB-107'))
  await post('/api/kb/articles/review', AS.officer, { id: 'KB-106', decision: 'reject', annotations: [], remark: 'Duplicate of KB-103.' })
  assert.equal((await state(AS.officer)).articles.find((x) => x.id === 'KB-106')?.rejection?.comment, 'Duplicate of KB-103.')
  assert.equal((await post('/api/kb/articles/review', AS.general, { id: 'KB-106', decision: 'approve', annotations: [], remark: '' })).status, 403)
})
