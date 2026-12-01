// Training routes: UC8, UC9, UC10, UC11, UC12, UC13, UC14, UC22, UC23, UC33.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TRAINING_MESSAGES as M } from '../../src/api/contracts/training'
import { AS, setup } from './helpers'

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString()
const section = { heading: 'Lookalike domains', body: 'Read the domain slowly from right to left.', questionIds: ['Q-0005', 'Q-9999'] }

test('UC8 create module: sequential id, unknown quiz questions dropped, audit; validation and role', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/training/modules', AS.trainer, { title: 'Wire Fraud Basics', description: 'How wire fraud requests look and how to verify them safely.', kind: 'general', estMinutes: 12, certifiable: true, sections: [section] })
  assert.equal(r.status, 200)
  assert.equal(r.json.id, 'MOD-1006')
  const mod = (await state(AS.trainer)).modules.find((m) => m.id === 'MOD-1006')
  assert.deepEqual(mod?.sections[0].questionIds, ['Q-0005'])
  assert.equal(count("audit_log WHERE event_type = 'Module Created' AND target = 'MOD-1006'"), 1)
  const bad = await post('/api/training/modules', AS.trainer, { title: 'Hi', description: 'x', kind: 'general', estMinutes: 5, certifiable: false, sections: [section] })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error?.field, 'title')
  assert.equal((await post('/api/training/modules', AS.general, { title: 'Wire Fraud Basics', description: 'How wire fraud requests look and how to verify them safely.', kind: 'general', estMinutes: 12, certifiable: true, sections: [section] })).status, 403)
})

test('UC9 assign: skips inactive and already-assigned users, notifies, audits; notify:false', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ assigned: string[] }>('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-1003', usernames: ['bfinch', 'fbaxter', 'jmorales', 'bfinch'], deadline: inDays(10) })
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.assigned, ['bfinch']) // fbaxter deactivated, jmorales already in progress, duplicates ignored
  const asg = (await state(AS.trainer)).assignments.find((a) => a.username === 'bfinch' && a.moduleId === 'MOD-1003')
  assert.equal(asg?.status, 'Not Started')
  assert.match(asg?.id ?? '', /^ASG-\d{5}$/)
  assert.equal(count("notifications WHERE recipient = 'bfinch' AND text LIKE 'New training assigned: Security Awareness: Safe Browsing and Devices (due %'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Training Assigned'"), 1)
  const quiet = await post('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-1003', usernames: ['ctorres'], deadline: inDays(10), notify: false })
  assert.equal(quiet.status, 200)
  assert.equal(count("notifications WHERE recipient = 'ctorres' AND text LIKE 'New training assigned%'"), 0)
})

test('UC9 alternates: past deadline, missing deadline, nobody eligible, unknown module, wrong role', async () => {
  const { post } = await setup()
  const past = await post('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-1003', usernames: ['bfinch'], deadline: inDays(-1) })
  assert.equal(past.json.error?.message, M.invalidDeadline)
  const none = await post('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-1003', usernames: ['bfinch'], deadline: null })
  assert.equal(none.json.error?.message, M.deadlineRequired)
  const inel = await post('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-1004', usernames: ['imensah', 'fbaxter'], deadline: inDays(5) })
  assert.equal(inel.json.error?.message, M.notEligible)
  assert.equal((await post('/api/training/assign', AS.trainer, { flow: 'standard', moduleId: 'MOD-0000', usernames: ['bfinch'], deadline: inDays(5) })).status, 404)
  assert.equal((await post('/api/training/assign', AS.officer, { flow: 'standard', moduleId: 'MOD-1003', usernames: ['bfinch'], deadline: inDays(5) })).status, 403)
})

test('UC22 / UC23: optional deadline, module kind must match the flow', async () => {
  const { post, count } = await setup()
  const ok = await post<{ assigned: string[] }>('/api/training/assign', AS.trainer, { flow: 'remedial', moduleId: 'MOD-1004', usernames: ['bfinch', 'imensah'], deadline: null })
  assert.deepEqual(ok.json.assigned, ['bfinch'])
  assert.equal(count("notifications WHERE recipient = 'bfinch' AND text = 'New remedial training assigned: Remedial: Spotting Lookalike Domains'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Remedial Training Assigned'"), 1)
  const wrongKind = await post('/api/training/assign', AS.trainer, { flow: 'awareness', moduleId: 'MOD-1004', usernames: ['ctorres'], deadline: null })
  assert.equal(wrongKind.json.error?.message, M.moduleUnavailable)
})

test('UC10 deadline: future only, notifies the assignee, audits old and new', async () => {
  const { post, state, count } = await setup()
  const d = inDays(20)
  assert.equal((await post('/api/training/deadline', AS.trainer, { assignmentId: 'ASG-10006', deadline: d })).status, 200)
  assert.equal((await state(AS.trainer)).assignments.find((a) => a.id === 'ASG-10006')?.deadline, d)
  assert.equal(count("notifications WHERE recipient = 'ctorres' AND text LIKE 'The deadline for \"Phishing Fundamentals\" is now %'"), 1)
  assert.equal(count("audit_log WHERE event_type = 'Deadline Changed' AND target = 'ctorres: Phishing Fundamentals'"), 1)
  assert.equal((await post('/api/training/deadline', AS.trainer, { assignmentId: 'ASG-10006', deadline: inDays(-2) })).json.error?.message, M.invalidDeadline)
  assert.equal((await post('/api/training/deadline', AS.trainer, { assignmentId: 'ASG-00000', deadline: d })).status, 404)
})

test('UC11 question bank: add, edit, validation, delete removes it from module quizzes', async () => {
  const { post, state, count } = await setup()
  const add = await post<{ id: string }>('/api/training/questions', AS.trainer, { text: 'What is a lookalike domain?', topic: '', choices: ['A typo', 'A domain imitating a real one'], correct: 1 })
  assert.equal(add.json.id, 'Q-0013')
  let s = await state(AS.trainer)
  assert.equal(s.questions.find((q) => q.id === 'Q-0013')?.topic, 'General')
  await post('/api/training/questions', AS.trainer, { id: 'Q-0013', text: 'What is a lookalike domain name?', topic: 'Domains', choices: ['A typo', 'An imitation', 'A subdomain'], correct: 1 })
  s = await state(AS.trainer)
  assert.equal(s.questions.find((q) => q.id === 'Q-0013')?.choices.length, 3)
  assert.equal((await post('/api/training/questions', AS.trainer, { text: 'Short', topic: '', choices: ['a', 'b'], correct: 0 })).json.error?.message, 'Question Too Short')
  assert.equal((await post('/api/training/questions', AS.trainer, { text: 'A long enough question?', topic: '', choices: ['a', 'b'], correct: 5 })).json.error?.message, 'Select Correct Answer')
  assert.equal((await post('/api/training/questions/delete', AS.trainer, { id: 'Q-0005' })).status, 200)
  s = await state(AS.trainer)
  assert.ok(!s.questions.some((q) => q.id === 'Q-0005'))
  assert.ok(s.modules.every((m) => m.sections.every((sec) => !sec.questionIds.includes('Q-0005'))))
  assert.equal(count("audit_log WHERE event_type IN ('Question Added', 'Question Edited', 'Question Deleted')"), 3)
  assert.equal((await post('/api/training/questions/delete', AS.trainer, { id: 'Q-0005' })).status, 404)
})

test('UC12 module player: start, progress never goes back, complete notifies, completed is final', async () => {
  const { post, state, count } = await setup()
  await post('/api/training/progress/start', AS.general, { assignmentId: 'ASG-10004' })
  let a = (await state(AS.general)).assignments.find((x) => x.id === 'ASG-10004')
  assert.equal(a?.status, 'In Progress')
  await post('/api/training/progress/save', AS.general, { assignmentId: 'ASG-10003', sectionsDone: 2 })
  await post('/api/training/progress/save', AS.general, { assignmentId: 'ASG-10003', sectionsDone: 1 })
  a = (await state(AS.general)).assignments.find((x) => x.id === 'ASG-10003')
  assert.equal(a?.sectionsDone, 2)
  assert.equal((await post('/api/training/progress/complete', AS.general, { assignmentId: 'ASG-10003' })).status, 200)
  a = (await state(AS.general)).assignments.find((x) => x.id === 'ASG-10003')
  assert.equal(a?.status, 'Completed')
  assert.equal(a?.sectionsDone, 3)
  assert.equal(a?.score, 100)
  assert.equal(count("notifications WHERE recipient = 'tnguyen' AND text = 'jmorales completed \"Security Awareness: Safe Browsing and Devices\".'"), 1)
  assert.equal((await post('/api/training/progress/complete', AS.general, { assignmentId: 'ASG-10003' })).json.error?.code, 'CONFLICT')
  assert.equal((await post('/api/training/progress/save', AS.general, { assignmentId: 'ASG-10003', sectionsDone: 1 })).json.error?.code, 'CONFLICT')
  // someone else's assignment
  assert.equal((await post('/api/training/progress/save', AS.general, { assignmentId: 'ASG-10006', sectionsDone: 1 })).status, 403)
})

test('UC13 inbox simulation: server grades the answers; incomplete is rejected', async () => {
  const { post, state, seed } = await setup()
  const answers = Object.fromEntries(seed.simEmails.map((e) => [e.id, e.isPhishing ? 'Phishing' : 'Legitimate']))
  answers.S1 = 'Legitimate' // one wrong out of nine
  const r = await post<{ id: string; score: number }>('/api/training/inbox-sim', AS.general, { answers, score: 100 })
  assert.equal(r.json.score, Math.round((8 / 9) * 100))
  assert.equal((await state(AS.general)).simResults[0]?.score, r.json.score)
  const partial = await post('/api/training/inbox-sim', AS.general, { answers: { S1: 'Phishing' } })
  assert.equal(partial.json.error?.message, M.simIncomplete)
})

test('UC14 compliance report: stores the record and audits; type checked', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/training/compliance-reports', AS.trainer, { type: 'Overdue Assignments' })
  assert.equal(r.json.id, 'RPT-0001')
  assert.equal((await state(AS.trainer)).complianceReports[0]?.type, 'Overdue Assignments')
  assert.equal(count("audit_log WHERE event_type = 'Compliance Report Generated' AND target = 'RPT-0001'"), 1)
  assert.equal((await post('/api/training/compliance-reports', AS.trainer, { type: 'Nope' })).json.error?.message, M.invalidReportType)
})

test('UC33 certificates: issue once, already issued, incomplete, not certifiable, not yours', async () => {
  const { post, state, count } = await setup()
  const r = await post<{ id: string }>('/api/training/certificates', AS.general, { moduleId: 'MOD-1002' })
  assert.equal(r.json.id, 'CERT-480212')
  assert.ok((await state(AS.general)).certificates.some((c) => c.id === 'CERT-480212'))
  assert.equal(count("audit_log WHERE event_type = 'Certificate Issued'"), 1)
  const again = await post('/api/training/certificates', AS.general, { moduleId: 'MOD-1002' })
  assert.equal(again.json.error?.code, 'DUPLICATE')
  assert.equal(again.json.error?.message, M.certAlreadyIssued)
  assert.equal((await post('/api/training/certificates', AS.general, { moduleId: 'MOD-1001' })).json.error?.message, M.certAlreadyIssued) // seeded
  assert.equal((await post('/api/training/certificates', AS.general, { moduleId: 'MOD-1004' })).json.error?.message, M.certIncomplete)
  assert.equal((await post('/api/training/certificates', AS.general, { moduleId: 'MOD-1005' })).json.error?.message, M.certUnauthorized)
  assert.equal((await post('/api/training/certificates', 'ctorres', { moduleId: 'MOD-1005' })).json.error?.message, M.certIncomplete)
})
