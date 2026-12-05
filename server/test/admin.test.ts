// UC3, UC4, UC5, UC34, UC35 (Site Administrator).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN_MESSAGES } from '../../src/api/contracts/admin'
import { AS, setup } from './helpers'

const NOTES = 'Reviewed permissions against the role definition; nothing unusual found.'

test('UC3 role change: updates role, audits, notifies the user; Site Administrator not assignable', async () => {
  const { post, state, count } = await setup()
  const audits = () => count("audit_log WHERE event_type = 'Role Changed' AND target = 'bfinch' AND old_value = 'General User' AND new_value = 'Training Coordinator'")
  const before = audits() // the seed has random historical entries of the same shape
  assert.equal((await post('/api/admin/users/manage', AS.admin, { username: 'bfinch', action: 'role', newRole: 'trainer' })).status, 200)
  assert.equal((await state(AS.admin)).users.find((u) => u.username === 'bfinch')?.role, 'trainer')
  assert.equal(audits(), before + 1)
  assert.equal(count("notifications WHERE recipient = 'bfinch' AND text = 'Your role has been changed from General User to Training Coordinator.'"), 1)
  const admin = await post('/api/admin/users/manage', AS.admin, { username: 'ctorres', action: 'role', newRole: 'admin' })
  assert.equal(admin.status, 400)
})

test('UC3 deactivate / reactivate / delete (delete drops group memberships, keeps history)', async () => {
  const { post, state, count } = await setup()
  const audits = () => count("audit_log WHERE event_type IN ('Account Deactivated', 'Account Reactivated', 'Account Deleted') AND target = 'ctorres'")
  const before = audits()
  await post('/api/admin/users/manage', AS.admin, { username: 'ctorres', action: 'deactivate' })
  assert.equal((await state(AS.admin)).users.find((u) => u.username === 'ctorres')?.status, 'Deactivated')
  await post('/api/admin/users/manage', AS.admin, { username: 'ctorres', action: 'reactivate' })
  assert.equal((await state(AS.admin)).users.find((u) => u.username === 'ctorres')?.status, 'Active')
  assert.equal((await post('/api/admin/users/manage', AS.admin, { username: 'ctorres', action: 'delete' })).status, 200)
  const s = await state(AS.admin)
  assert.ok(!s.users.some((u) => u.username === 'ctorres'))
  assert.ok(s.groups.every((g) => !g.members.includes('ctorres')))
  assert.ok(s.reports.some((r) => r.reporter === 'ctorres'), 'history keeps the username')
  assert.equal(audits(), before + 3)
  assert.equal((await post('/api/admin/users/manage', AS.admin, { username: 'ctorres', action: 'deactivate' })).status, 404)
})

test('UC3 own account and non-admins are rejected', async () => {
  const { post } = await setup()
  const own = await post('/api/admin/users/manage', AS.admin, { username: AS.admin, action: 'deactivate' })
  assert.equal(own.status, 403)
  assert.equal(own.json.error?.message, ADMIN_MESSAGES.ownAccount)
  assert.equal((await post('/api/admin/users/manage', AS.officer, { username: 'bfinch', action: 'deactivate' })).status, 403)
})

test('UC4 policies: saves, one audit entry per changed setting, ranges and domains validated', async () => {
  const { post, state, count } = await setup()
  const p = (await state(AS.admin)).policies
  const r = await post('/api/admin/policies', AS.admin, { ...p, minPasswordLength: 12, sessionTimeoutMinutes: 60, approvedDomains: ['montclair.edu'] })
  assert.equal(r.status, 200)
  const after = (await state(null)).policies
  assert.equal(after.minPasswordLength, 12)
  assert.deepEqual(after.approvedDomains, ['montclair.edu'])
  // Three settings changed -> three new entries by this admin with these exact labels.
  assert.equal(count("audit_log WHERE event_type = 'Policy Changed' AND target = 'Minimum Password Length' AND old_value = '10' AND new_value = '12'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Policy Changed' AND target = 'Session Timeout' AND old_value = '30 minutes' AND new_value = '1 hour'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Policy Changed' AND target = 'Approved Registration Domains' AND new_value = 'montclair.edu'"), 1)
  const range = await post('/api/admin/policies', AS.admin, { ...after, failedAttempts: 11 })
  assert.equal(range.json.error?.field, 'failedAttempts')
  assert.equal(range.json.error?.message, 'Enter a value between 5 and 10.')
  const none = await post('/api/admin/policies', AS.admin, { ...after, approvedDomains: [] })
  assert.equal(none.json.error?.message, ADMIN_MESSAGES.domainRequired)
  assert.equal((await post('/api/admin/policies', AS.trainer, after)).status, 403)
})

test('UC5 flag audit entry (conditional) and record an export', async () => {
  const { post, state, count } = await setup()
  const entry = (await state(AS.admin)).audit.find((e) => !e.flagged)!
  assert.equal((await post('/api/admin/audit/flag', AS.admin, { id: entry.id })).status, 200)
  assert.ok((await state(AS.admin)).audit.find((e) => e.id === entry.id)?.flagged)
  const again = await post('/api/admin/audit/flag', AS.admin, { id: entry.id })
  assert.equal(again.json.error?.code, 'CONFLICT')
  assert.equal((await post('/api/admin/audit/export', AS.admin, { fileName: 'audit_log_2026-09-01_2026-11-30.csv', count: 50 })).status, 200)
  assert.equal(count("audit_log WHERE event_type = 'Audit Export' AND target = 'audit_log_2026-09-01_2026-11-30.csv' AND new_value = '50 record(s)'"), 1)
  assert.equal((await post('/api/admin/audit/export', AS.admin, { fileName: '../etc/passwd', count: 1 })).status, 400)
})

test('UC34 access review: seeded lock held by another admin, claim, submit only by holder', async () => {
  const { post, state, count } = await setup()
  const locked = await post('/api/admin/access-review/begin', AS.admin, { username: 'hsato' })
  assert.equal(locked.status, 409)
  assert.equal(locked.json.error?.message, ADMIN_MESSAGES.reviewLocked)
  assert.equal((await post('/api/admin/access-review/begin', AS.admin, { username: 'ctorres' })).status, 200)
  // Another administrator cannot take over or submit.
  assert.equal((await post('/api/admin/access-review/begin', 'mvance', { username: 'ctorres' })).status, 409)
  assert.equal((await post('/api/admin/access-review/submit', 'mvance', { username: 'ctorres', classification: 'Access Approved', notes: NOTES })).status, 409)
  const bad = await post('/api/admin/access-review/submit', AS.admin, { username: 'ctorres', classification: 'Nope', notes: NOTES })
  assert.equal(bad.json.error?.message, ADMIN_MESSAGES.classification)
  assert.equal((await post('/api/admin/access-review/submit', AS.admin, { username: 'ctorres', classification: 'Access Modification Required', notes: NOTES })).status, 200)
  const u = (await state(AS.admin)).users.find((x) => x.username === 'ctorres')
  assert.equal(u?.accessReview, 'Action Required')
  assert.equal(u?.reviewLockedBy, undefined)
  assert.equal(u?.accessReviewNotes?.classification, 'Access Modification Required')
  assert.equal(count("audit_log WHERE event_type = 'Access Review Completed' AND target = 'ctorres'"), 1)
})

test('UC35 flag activity; already flagged (10A2) is a conflict', async () => {
  const { post, state, count } = await setup()
  const already = await post('/api/admin/activity/flag', AS.admin, { id: 'LOG-20110', reason: 'Other Suspicious Activity', notes: NOTES })
  assert.equal(already.status, 409)
  assert.equal(already.json.error?.message, ADMIN_MESSAGES.activityAlreadyFlagged)
  const ok = await post('/api/admin/activity/flag', AS.admin, { id: 'LOG-20100', reason: 'Repeated Failed Login Attempts', notes: NOTES })
  assert.equal(ok.status, 200)
  assert.equal((await state(AS.admin)).activity.find((a) => a.id === 'LOG-20100')?.flag?.by, AS.admin)
  assert.equal(count("audit_log WHERE event_type = 'Activity Flagged' AND target = 'LOG-20100'"), 1)
  assert.equal((await post('/api/admin/activity/flag', AS.admin, { id: 'LOG-20101', reason: 'Bad reason', notes: NOTES })).json.error?.field, 'reason')
  assert.equal((await post('/api/admin/activity/flag', AS.admin, { id: 'LOG-20101', reason: 'Other Suspicious Activity', notes: 'short' })).json.error?.field, 'notes')
  assert.equal((await post('/api/admin/activity/flag', AS.officer, { id: 'LOG-20101', reason: 'Other Suspicious Activity', notes: NOTES })).status, 403)
})
