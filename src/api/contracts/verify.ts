// Contracts for UC31 Verify Email Sender.

import type { SenderVerdict } from '../../store/mockRules'

export interface VerifySenderArgs {
  email: string
  /** false = Demo Controls save failure: return the verdict without storing history (UC31 alternate). */
  save: boolean
}
export type VerifySenderResult = SenderVerdict
