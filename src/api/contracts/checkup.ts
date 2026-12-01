// Contracts for UC32 Complete Personal Security Checkup.

export interface SubmitCheckupArgs {
  /** Question id -> chosen answer index (see src/lib/checkup.ts). */
  answers: Record<string, number>
}

export interface CheckupResultOut {
  id: string
  score: number
  recommendations: string[]
}
