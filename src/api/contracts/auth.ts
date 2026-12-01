// Contracts for login, registration (UC1), and password reset (UC2). No passwords are ever sent:
// login is a mock and the backend does not store passwords (CLAUDE.md Section 3.1).

export interface LoginArgs {
  username: string
  /** true for the Demo sign-in buttons and the role switcher: log in as exactly this account. */
  demo?: boolean
}
export interface LoginResult {
  username: string
}

export interface RegisterArgs {
  username: string
  email: string
  /** Length of the chosen password, so the server can re-check the UC1 rule without seeing it. */
  passwordLength: number
}

export interface ResetPasswordArgs {
  email: string
  passwordLength: number
}
