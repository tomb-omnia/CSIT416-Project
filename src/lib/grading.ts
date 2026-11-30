// UC13 Inbox Analysis Simulation grading. Pure, so the page (review screen), the mock data layer,
// and the local backend (which recomputes the stored score) agree.

import type { SimEmail } from '../store/types'

export type SimAnswer = 'Phishing' | 'Legitimate'

/** Passing score suggested on the results screen. */
export const SIM_PASS = 70

export const expectedAnswer = (e: SimEmail): SimAnswer => (e.isPhishing ? 'Phishing' : 'Legitimate')

/** Emails without a valid answer (UC13 "Simulation Incomplete"). */
export const unansweredEmails = (emails: SimEmail[], answers: Record<string, SimAnswer>) =>
  emails.filter((e) => answers[e.id] !== 'Phishing' && answers[e.id] !== 'Legitimate')

export function gradeInboxSim(emails: SimEmail[], answers: Record<string, SimAnswer>) {
  const correct = emails.filter((e) => answers[e.id] === expectedAnswer(e))
  const wrong = emails.filter((e) => !correct.includes(e))
  const score = emails.length ? Math.round((correct.length / emails.length) * 100) : 0
  return { correct, wrong, score }
}
