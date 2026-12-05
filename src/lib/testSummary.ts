// UC24: phishing test statistics and the saved summary text. Shared by the results page, the
// mock data layer, and the local backend (which recomputes the summary from stored results).

import type { TestResult } from '../store/types'

export interface TestStats {
  n: number
  counts: { received: number; opened: number; clicked: number; reported: number }
  /** Percent of recipients who clicked (the failure rate). */
  failRate: number
  failed: string[]
}

export function testStats(res: TestResult[]): TestStats {
  const n = res.length
  const counts = { received: res.filter((r) => r.received).length, opened: res.filter((r) => r.opened).length, clicked: res.filter((r) => r.clicked).length, reported: res.filter((r) => r.reported).length }
  return { n, counts, failRate: n ? Math.round((counts.clicked / n) * 100) : 0, failed: res.filter((r) => r.clicked).map((r) => r.username) }
}

export function testSummaryText({ n, counts, failRate, failed }: TestStats): string {
  const pct = (v: number) => Math.round((v / Math.max(1, n)) * 100)
  return `${n} user(s) received the test. ${counts.opened} opened it (${pct(counts.opened)}%), ${counts.clicked} clicked the link (failure rate ${failRate}%), and ${counts.reported} reported it (${pct(counts.reported)}%). ${failed.length ? `Users needing additional training: ${failed.join(', ')}.` : 'No users failed the test.'}`
}
