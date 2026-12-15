// Contracts for login, role switching, credential verification, registration (UC1), and password reset (UC2).

import type { Role } from '../../store/types'

export interface LoginArgs {
  username: string
  /** Real password for standard login in backend mode; optional for demo buttons / legacy callers. */
  password?: string
  /** true for the Demo sign-in buttons: log in as exactly this account. */
  demo?: boolean
}
export interface LoginResult {
  username: string
  token?: string
  expiresAt?: string
}

export interface SwitchRoleArgs {
  role: Role
}

export interface VerifyPasswordArgs {
  password: string
}

export interface RegisterArgs {
  username: string
  email: string
  password?: string
  /** Length of the chosen password, so the server can re-check the UC1 rule. */
  passwordLength: number
}

export interface RequestResetArgs {
  email: string
}
export interface RequestResetResult {
  ok: true
  /** Returned in local prototype mode so the unauthenticated "Check your inbox" panel can open the link. */
  demoToken?: string
}

export interface ResetPasswordArgs {
  email: string
  password?: string
  passwordLength: number
  token?: string
}
