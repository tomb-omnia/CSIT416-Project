// Training: UC8 Create Training Modules, UC9 Assign Training, UC10 Manage Deadlines, UC11 Question
// Bank, UC12 Complete Learning Modules, UC13 Inbox Analysis Simulation, UC14 Compliance Report,
// UC22 Assign Remedial Training, UC23 Assign Security Awareness Training, UC33 Training Certificates.

import { defineAction, requireMe, type ActionCtx } from './action'
import { ApiError, apiFetch } from './client'
import type { Created } from './contracts/common'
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
} from './contracts/training'
import * as V from '../lib/validators'
import { nextSeqId } from '../lib/ids'
import { fmtDate, nowIso } from '../lib/dates'
import { gradeInboxSim, unansweredEmails } from '../lib/grading'
import { assignmentAuditEvent, assignmentNotification, checkAssignableModule, checkDeadlineIso, deadlineNotification, splitAssignees } from '../lib/trainingRules'
import { pushAudit, pushNotification } from '../store/draftHelpers'
import type { Assignment, Question } from '../store/types'

const fail = (code: ConstructorParameters<typeof ApiError>[0], message: string, field?: string): never => {
  throw new ApiError(code, message, field)
}

/** The caller's own assignment (UC12 / UC33), or an error. */
function ownAssignment(ctx: ActionCtx, assignmentId: string): Assignment {
  const me = requireMe(ctx)
  const a = ctx.getState().assignments.find((x) => x.id === assignmentId)
  if (!a) return fail('NOT_FOUND', M.assignmentNotFound)
  if (a.username !== me.username) return fail('FORBIDDEN', M.notYourAssignment)
  return a
}

export const training = {
  /** UC8 */
  createModule: defineAction<CreateModuleArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.moduleTitle(a.title) ?? V.moduleDescription(a.description) ?? V.moduleContent(a.sections)
      if (err) fail('VALIDATION', err)
      const id = nextSeqId('MOD', ctx.getState().modules.map((m) => m.id))
      const at = nowIso()
      const title = a.title.trim()
      ctx.mutate((d) => {
        d.modules.push({ id, title, description: a.description.trim(), kind: a.kind, estMinutes: Number(a.estMinutes) || 15, sections: a.sections, certifiable: a.certifiable, available: true, createdBy: me.username, createdAt: at })
        pushAudit(d, me, 'Module Created', id, { newValue: title })
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/training/modules', a),
  }),

  /** UC9, UC22, UC23: inactive users and users who already have the module (not completed) are skipped. */
  assign: defineAction<AssignTrainingArgs, AssignTrainingResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const mod = s.modules.find((m) => m.id === a.moduleId)
      const modErr = checkAssignableModule(a.flow, mod)
      if (modErr) fail(modErr === M.moduleNotFound ? 'NOT_FOUND' : 'VALIDATION', modErr, 'moduleId')
      const dErr = checkDeadlineIso(a.deadline, a.flow === 'standard')
      if (dErr) fail('VALIDATION', dErr, 'deadline')
      if (a.usernames.length === 0) fail('VALIDATION', M.noUsers, 'users')
      const { eligible } = splitAssignees(s.users, s.assignments, a.moduleId, a.usernames)
      if (eligible.length === 0) fail('VALIDATION', M.notEligible, 'users')
      const ids: string[] = s.assignments.map((x) => x.id)
      const rows: Assignment[] = eligible.map((username) => {
        const id = nextSeqId('ASG', ids, 5)
        ids.push(id)
        return { id, moduleId: a.moduleId, username, assignedAt: nowIso(), assignedBy: me.username, deadline: a.deadline, status: 'Not Started', sectionsDone: 0, completedAt: null, score: null }
      })
      const title = mod!.title
      ctx.mutate((d) => {
        d.assignments.push(...rows)
        if (a.notify !== false) pushNotification(d, eligible, assignmentNotification(a.flow, title, a.deadline), '/my-training')
        pushAudit(d, me, assignmentAuditEvent(a.flow), title, { newValue: eligible.join(', ') })
      })
      return { assigned: eligible }
    },
    backend: (a) => apiFetch<AssignTrainingResult>('POST', '/api/training/assign', a),
  }),

  /** UC10 */
  updateDeadline: defineAction<UpdateDeadlineArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const asg = s.assignments.find((x) => x.id === a.assignmentId)
      if (!asg) return fail('NOT_FOUND', M.assignmentNotFound)
      const dErr = checkDeadlineIso(a.deadline, true)
      if (dErr) fail('VALIDATION', dErr, 'deadline')
      const title = s.modules.find((m) => m.id === asg.moduleId)?.title
      ctx.mutate((d) => {
        const x = d.assignments.find((y) => y.id === asg.id)
        if (x) x.deadline = a.deadline
        if (a.notify !== false) pushNotification(d, asg.username, deadlineNotification(title, a.deadline), '/my-training')
        pushAudit(d, me, 'Deadline Changed', `${asg.username}: ${title}`, { oldValue: fmtDate(asg.deadline), newValue: fmtDate(a.deadline) })
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/training/deadline', a)
    },
  }),

  /** UC11 add (no id) or edit */
  saveQuestion: defineAction<SaveQuestionArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const err = V.questionText(a.text) ?? V.answerChoices(a.choices) ?? V.correctAnswer(a.correct, a.choices.length)
      if (err) fail('VALIDATION', err)
      const qs = ctx.getState().questions
      if (a.id && !qs.some((q) => q.id === a.id)) fail('NOT_FOUND', M.questionNotFound)
      const id = a.id ?? nextSeqId('Q', qs.map((q) => q.id))
      const data: Question = { id, text: a.text.trim(), topic: a.topic.trim() || 'General', choices: a.choices.map((c) => c.trim()), correct: a.correct }
      ctx.mutate((d) => {
        const i = d.questions.findIndex((x) => x.id === id)
        if (i >= 0) d.questions[i] = data
        else d.questions.push(data)
        pushAudit(d, me, a.id ? 'Question Edited' : 'Question Added', id)
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/training/questions', a),
  }),

  /** UC11 delete: also removes the question from every module section quiz. */
  deleteQuestion: defineAction<DeleteQuestionArgs>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!ctx.getState().questions.some((q) => q.id === a.id)) fail('NOT_FOUND', M.questionNotFound)
      ctx.mutate((d) => {
        d.questions = d.questions.filter((x) => x.id !== a.id)
        for (const m of d.modules) for (const sec of m.sections) sec.questionIds = sec.questionIds.filter((x) => x !== a.id)
        pushAudit(d, me, 'Question Deleted', a.id)
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/training/questions/delete', a)
    },
  }),

  /** UC12 5A1: opening a module marks it In Progress (no-op otherwise). */
  startModule: defineAction<AssignmentRef>({
    mock: (ctx, a) => {
      const asg = ownAssignment(ctx, a.assignmentId)
      if (asg.status !== 'Not Started') return
      ctx.mutate((d) => {
        const x = d.assignments.find((y) => y.id === asg.id)
        if (x && x.status === 'Not Started') x.status = 'In Progress'
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/training/progress/start', a)
    },
  }),

  /** UC12: record sections completed so far (never goes backwards). */
  saveProgress: defineAction<SaveProgressArgs>({
    mock: (ctx, a) => {
      const asg = ownAssignment(ctx, a.assignmentId)
      if (asg.status === 'Completed') fail('CONFLICT', M.alreadyCompleted)
      const total = ctx.getState().modules.find((m) => m.id === asg.moduleId)?.sections.length ?? a.sectionsDone
      const n = Math.max(0, Math.min(Math.floor(a.sectionsDone), total))
      ctx.mutate((d) => {
        const x = d.assignments.find((y) => y.id === asg.id)
        if (x && x.status !== 'Completed') {
          x.sectionsDone = Math.max(x.sectionsDone, n)
          x.status = 'In Progress'
        }
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/training/progress/save', a)
    },
  }),

  /** UC12: finish the module; notifies the coordinator who assigned it. */
  completeModule: defineAction<AssignmentRef>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const asg = ownAssignment(ctx, a.assignmentId)
      if (asg.status === 'Completed') fail('CONFLICT', M.alreadyCompleted)
      const mod = ctx.getState().modules.find((m) => m.id === asg.moduleId)
      if (!mod) return fail('NOT_FOUND', M.moduleNotFound)
      const at = nowIso()
      ctx.mutate((d) => {
        const x = d.assignments.find((y) => y.id === asg.id)
        if (x) Object.assign(x, { status: 'Completed', sectionsDone: mod.sections.length, completedAt: at, score: 100 })
        pushNotification(d, asg.assignedBy, `${me.username} completed "${mod.title}".`, '/training/reports')
      })
    },
    backend: async (a) => {
      await apiFetch('POST', '/api/training/progress/complete', a)
    },
  }),

  /** UC13: the score is computed from the answers (on the server in full mode). */
  submitInboxSim: defineAction<SubmitInboxSimArgs, InboxSimResult>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      if (s.simEmails.length === 0) fail('VALIDATION', M.noEmails)
      if (unansweredEmails(s.simEmails, a.answers).length) fail('VALIDATION', M.simIncomplete)
      const { score } = gradeInboxSim(s.simEmails, a.answers)
      const id = nextSeqId('SIM', s.simResults.map((r) => r.id))
      const at = nowIso()
      ctx.mutate((d) => {
        d.simResults.unshift({ id, username: me.username, at, score })
      })
      return { id, score }
    },
    backend: (a) => apiFetch<InboxSimResult>('POST', '/api/training/inbox-sim', a),
  }),

  /** UC14: stores the report record; the rows are computed on the page. */
  generateComplianceReport: defineAction<GenerateComplianceArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      if (!(COMPLIANCE_REPORT_TYPES as readonly string[]).includes(a.type)) fail('VALIDATION', M.invalidReportType, 'type')
      const id = nextSeqId('RPT', ctx.getState().complianceReports.map((r) => r.id))
      const at = nowIso()
      ctx.mutate((d) => {
        d.complianceReports.unshift({ id, at, by: me.username, type: a.type })
        pushAudit(d, me, 'Compliance Report Generated', id, { newValue: a.type })
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/training/compliance-reports', a),
  }),

  /** UC33: one certificate per user and module. */
  issueCertificate: defineAction<IssueCertificateArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()
      const mod = s.modules.find((m) => m.id === a.moduleId)
      const asg = s.assignments.find((x) => x.moduleId === a.moduleId && x.username === me.username)
      if (!mod || !asg) return fail('FORBIDDEN', M.certUnauthorized)
      if (s.certificates.some((c) => c.username === me.username && c.moduleId === a.moduleId)) fail('DUPLICATE', M.certAlreadyIssued)
      if (asg.status !== 'Completed') fail('VALIDATION', M.certIncomplete)
      if (!mod.certifiable) fail('VALIDATION', M.certUnavailable)
      const id = nextSeqId('CERT', s.certificates.map((c) => c.id), 6)
      const at = nowIso()
      ctx.mutate((d) => {
        d.certificates.push({ id, username: me.username, moduleId: mod.id, assignmentId: asg.id, completionDate: asg.completedAt ?? at, issueDate: at })
        pushAudit(d, me, 'Certificate Issued', me.username, { newValue: `${mod.title} (${id})` })
      })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/training/certificates', a),
  }),
}
