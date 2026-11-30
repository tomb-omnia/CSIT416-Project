// Types shared by the app's data layer (src/api) and the local backend (server/).
// Type-only module: safe for both sides to import.

export type ApiErrorCode = 'VALIDATION' | 'DUPLICATE' | 'CONFLICT' | 'FORBIDDEN' | 'NOT_FOUND' | 'UNAUTHENTICATED' | 'NETWORK' | 'SERVER'

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; field?: string }
}

/** Actions that send notifications take this, so Demo Controls "Notification failure" works in both modes. */
export interface NotifyOption {
  /** false = the save happens but notifications are skipped (the page shows its partial-failure message). */
  notify?: boolean
}

export interface Created {
  id: string
}
