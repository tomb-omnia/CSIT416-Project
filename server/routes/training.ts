// Training routes: UC8 modules, UC9 / UC22 / UC23 assignments, UC10 deadlines, UC11 question bank,
// UC12 module player, UC13 inbox simulation, UC14 compliance reports, UC33 certificates.
// Same pattern as routes/email.ts; checks shared with mock mode live in src/lib/trainingRules.ts.

import { Hono } from 'hono'
import type { Created } from '../../src/api/contracts/common'
import {
  COMPLIANCE_REPORT_TYPES,
  TRAINING_MESSAGES as M,
  type AssignmentRef,
  type AssignTrainingArgs,
  type AssignTrainingResult,
  type CreateModuleArgs,
  type DeleteQuestionArgs,
  type GenerateComplianceArgs,
  type InboxSimResult,
  type IssueCertificateArgs,
  type SaveProgressArgs,
  type SaveQuestionArgs,
  type SubmitInboxSimArgs,
  type UpdateDeadlineArgs,
} from '../../src/api/contracts/training'
import * as V from '../../src/lib/validators'
import { fmtDate, nowIso } from '../../src/lib/dates'
import { gradeInboxSim, unansweredEmails } from '../../src/lib/grading'
import { assignmentAuditEvent, assignmentNotification, checkAssignableModule, checkDeadlineIso, deadlineNotification, splitAssignees } from '../../src/lib/trainingRules'
import type { Assignment, ModuleKind, User } from '../../src/store/types'
import { requireRole, type AppEnv } from '../auth'
import { tx, type DB } from '../db'
import { ApiError, badRequest, conflict, duplicate, forbidden, notFound } from '../lib/errors'
import { nextId, notify, writeAudit } from '../lib/effects'
import { body, check } from '../lib/http'
import { insertItem, loadItems, updateItem } from '../tables/define'
import { assignmentsTable, certificatesTable, complianceReportsTable, modulesTable, questionsTable, simEmailsTable, simResultsTable, usersTable } from '../tables'

const KINDS: ModuleKind[] = ['general', 'remedial', 'awareness']

/** The caller's own assignment, or 404 / 403 (UC12). */
function ownAssignment(db: DB, me: User, assignmentId: string): Assignment {
  const a = loadItems(db, assignmentsTable, 'id = ?', assignmentId ?? '')[0]
  if (!a) throw notFound(M.assignmentNotFound)
  if (a.username !== me.username) throw forbidden(M.notYourAssignment)
  return a
}

export function trainingRoutes(db: DB) {
  const r = new Hono<AppEnv>()

  // UC8 Create Training Modules
  r.post('/modules', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<CreateModuleArgs>(c)
    const sections = Array.isArray(a.sections) ? a.sections : []
    check(V.moduleTitle(a.title ?? ''), 'title')
    check(V.moduleDescription(a.description ?? ''), 'description')
    check(V.moduleContent(sections), 'sections')
    if (!KINDS.includes(a.kind)) throw badRequest('Invalid module type.', 'kind')
    const id = tx(db, () => {
      const questionIds = new Set(loadItems(db, questionsTable).map((q) => q.id))
      const clean = sections.map((s) => ({ heading: String(s.heading), body: String(s.body), questionIds: (s.questionIds ?? []).filter((q) => questionIds.has(q)) }))
      const id = nextId(db, 'modules', 'id', 'MOD')
      const title = a.title.trim()
      insertItem(db, modulesTable, { id, title, description: a.description.trim(), kind: a.kind, estMinutes: Number(a.estMinutes) || 15, sections: clean, certifiable: !!a.certifiable, available: true, createdBy: me.username, createdAt: nowIso() })
      writeAudit(db, me, 'Module Created', id, { newValue: title })
      return id
    })
    return c.json<Created>({ id })
  })

  // UC9 / UC22 / UC23: inactive users and users already holding the module (not completed) are skipped.
  r.post('/assign', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<AssignTrainingArgs>(c)
    if (!['standard', 'remedial', 'awareness'].includes(a.flow)) throw badRequest('Invalid assignment type.', 'flow')
    const usernames = Array.isArray(a.usernames) ? a.usernames.map(String) : []
    const assigned = tx(db, () => {
      const mod = loadItems(db, modulesTable, 'id = ?', a.moduleId ?? '')[0]
      const modErr = checkAssignableModule(a.flow, mod)
      if (modErr) throw modErr === M.moduleNotFound ? notFound(modErr) : badRequest(modErr, 'moduleId')
      check(checkDeadlineIso(a.deadline ?? null, a.flow === 'standard'), 'deadline')
      if (usernames.length === 0) throw badRequest(M.noUsers, 'users')
      const users = loadItems(db, usersTable)
      const assignments = loadItems(db, assignmentsTable, 'module_id = ?', mod!.id)
      const { eligible } = splitAssignees(users, assignments, mod!.id, usernames)
      if (eligible.length === 0) throw badRequest(M.notEligible, 'users')
      const at = nowIso()
      for (const username of eligible)
        insertItem(db, assignmentsTable, { id: nextId(db, 'assignments', 'id', 'ASG', 5), moduleId: mod!.id, username, assignedAt: at, assignedBy: me.username, deadline: a.deadline ?? null, status: 'Not Started', sectionsDone: 0, completedAt: null, score: null })
      if (a.notify !== false) notify(db, eligible, assignmentNotification(a.flow, mod!.title, a.deadline ?? null), '/my-training')
      writeAudit(db, me, assignmentAuditEvent(a.flow), mod!.title, { newValue: eligible.join(', ') })
      return eligible
    })
    return c.json<AssignTrainingResult>({ assigned })
  })

  // UC10 Manage Training Completion Deadlines
  r.post('/deadline', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<UpdateDeadlineArgs>(c)
    check(checkDeadlineIso(a.deadline ?? null, true), 'deadline')
    tx(db, () => {
      const asg = loadItems(db, assignmentsTable, 'id = ?', a.assignmentId ?? '')[0]
      if (!asg) throw notFound(M.assignmentNotFound)
      const title = loadItems(db, modulesTable, 'id = ?', asg.moduleId)[0]?.title
      updateItem(db, assignmentsTable, 'id', asg.id, { deadline: a.deadline })
      if (a.notify !== false) notify(db, asg.username, deadlineNotification(title, a.deadline), '/my-training')
      writeAudit(db, me, 'Deadline Changed', `${asg.username}: ${title}`, { oldValue: fmtDate(asg.deadline), newValue: fmtDate(a.deadline) })
    })
    return c.json({ ok: true })
  })

  // UC11 add (no id) or edit a question
  r.post('/questions', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<SaveQuestionArgs>(c)
    const choices = Array.isArray(a.choices) ? a.choices.map(String) : []
    check(V.questionText(a.text ?? ''), 'text')
    check(V.answerChoices(choices), 'choices')
    check(V.correctAnswer(typeof a.correct === 'number' ? a.correct : null, choices.length), 'correct')
    const id = tx(db, () => {
      const data = { text: a.text.trim(), topic: (a.topic ?? '').trim() || 'General', choices: choices.map((x) => x.trim()), correct: a.correct }
      if (a.id) {
        if (!updateItem(db, questionsTable, 'id', a.id, data)) throw notFound(M.questionNotFound)
        writeAudit(db, me, 'Question Edited', a.id)
        return a.id
      }
      const id = nextId(db, 'questions', 'id', 'Q')
      insertItem(db, questionsTable, { id, ...data })
      writeAudit(db, me, 'Question Added', id)
      return id
    })
    return c.json<Created>({ id })
  })

  // UC11 delete: also removes the question from every module section quiz.
  r.post('/questions/delete', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<DeleteQuestionArgs>(c)
    tx(db, () => {
      if (!db.prepare('DELETE FROM questions WHERE id = ?').run(a.id ?? '').changes) throw notFound(M.questionNotFound)
      for (const m of loadItems(db, modulesTable)) {
        if (!m.sections.some((s) => s.questionIds.includes(a.id))) continue
        updateItem(db, modulesTable, 'id', m.id, { sections: m.sections.map((s) => ({ ...s, questionIds: s.questionIds.filter((q) => q !== a.id) })) })
      }
      writeAudit(db, me, 'Question Deleted', a.id)
    })
    return c.json({ ok: true })
  })

  // UC12 5A1: opening a module marks it In Progress (no-op otherwise).
  r.post('/progress/start', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<AssignmentRef>(c)
    tx(db, () => {
      const asg = ownAssignment(db, me, a.assignmentId)
      db.prepare("UPDATE assignments SET status = 'In Progress' WHERE id = ? AND status = 'Not Started'").run(asg.id)
    })
    return c.json({ ok: true })
  })

  // UC12: sections completed so far; never goes backwards, never changes a Completed assignment.
  r.post('/progress/save', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<SaveProgressArgs>(c)
    tx(db, () => {
      const asg = ownAssignment(db, me, a.assignmentId)
      const total = loadItems(db, modulesTable, 'id = ?', asg.moduleId)[0]?.sections.length ?? 0
      const n = Math.max(0, Math.min(Math.floor(Number(a.sectionsDone) || 0), total))
      const changed = db
        .prepare("UPDATE assignments SET sections_done = MAX(sections_done, ?), status = 'In Progress' WHERE id = ? AND status != 'Completed'")
        .run(n, asg.id).changes
      if (!changed) throw conflict(M.alreadyCompleted)
    })
    return c.json({ ok: true })
  })

  // UC12: finish the module; notifies the coordinator who assigned it.
  r.post('/progress/complete', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<AssignmentRef>(c)
    tx(db, () => {
      const asg = ownAssignment(db, me, a.assignmentId)
      const mod = loadItems(db, modulesTable, 'id = ?', asg.moduleId)[0]
      if (!mod) throw notFound(M.moduleNotFound)
      const changed = db
        .prepare("UPDATE assignments SET status = 'Completed', sections_done = ?, completed_at = ?, score = 100 WHERE id = ? AND status != 'Completed'")
        .run(mod.sections.length, nowIso(), asg.id).changes
      if (!changed) throw conflict(M.alreadyCompleted)
      notify(db, asg.assignedBy, `${me.username} completed "${mod.title}".`, '/training/reports')
    })
    return c.json({ ok: true })
  })

  // UC13: the server grades the submitted answers; the stored score never comes from the client.
  r.post('/inbox-sim', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<SubmitInboxSimArgs>(c)
    const answers = a.answers && typeof a.answers === 'object' ? a.answers : {}
    const out = tx(db, () => {
      const emails = loadItems(db, simEmailsTable)
      if (emails.length === 0) throw badRequest(M.noEmails)
      if (unansweredEmails(emails, answers).length) throw badRequest(M.simIncomplete)
      const { score } = gradeInboxSim(emails, answers)
      const id = nextId(db, 'sim_results', 'id', 'SIM')
      insertItem(db, simResultsTable, { id, username: me.username, at: nowIso(), score })
      return { id, score }
    })
    return c.json<InboxSimResult>(out)
  })

  // UC14: stores the report record; the rows are computed on the page.
  r.post('/compliance-reports', async (c) => {
    const me = requireRole(c.var.viewer, 'trainer')
    const a = await body<GenerateComplianceArgs>(c)
    if (!(COMPLIANCE_REPORT_TYPES as readonly string[]).includes(a.type)) throw badRequest(M.invalidReportType, 'type')
    const id = tx(db, () => {
      const id = nextId(db, 'compliance_reports', 'id', 'RPT')
      insertItem(db, complianceReportsTable, { id, at: nowIso(), by: me.username, type: a.type })
      writeAudit(db, me, 'Compliance Report Generated', id, { newValue: a.type })
      return id
    })
    return c.json<Created>({ id })
  })

  // UC33: one certificate per user and module, enforced by UNIQUE(username, module_id).
  r.post('/certificates', async (c) => {
    const me = requireRole(c.var.viewer, 'general')
    const a = await body<IssueCertificateArgs>(c)
    const id = tx(db, () => {
      const mod = loadItems(db, modulesTable, 'id = ?', a.moduleId ?? '')[0]
      const asg = loadItems(db, assignmentsTable, 'module_id = ? AND username = ?', a.moduleId ?? '', me.username)[0]
      if (!mod || !asg) throw new ApiError(403, 'FORBIDDEN', M.certUnauthorized)
      if (db.prepare('SELECT 1 FROM certificates WHERE username = ? AND module_id = ?').get(me.username, mod.id)) throw duplicate(M.certAlreadyIssued)
      if (asg.status !== 'Completed') throw badRequest(M.certIncomplete)
      if (!mod.certifiable) throw badRequest(M.certUnavailable)
      const id = nextId(db, 'certificates', 'id', 'CERT', 6)
      const at = nowIso()
      insertItem(db, certificatesTable, { id, username: me.username, moduleId: mod.id, assignmentId: asg.id, completionDate: asg.completedAt ?? at, issueDate: at })
      writeAudit(db, me, 'Certificate Issued', me.username, { newValue: `${mod.title} (${id})` })
      return id
    })
    return c.json<Created>({ id })
  })

  return r
}
