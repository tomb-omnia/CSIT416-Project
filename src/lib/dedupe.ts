// Duplicate-report keys (UC15 8A2, UC29 6A2). Shared by the client pre-check, the
// mock data layer, and the local backend, which stores the key in a UNIQUE column so the
// database enforces it (CLAUDE.md Section 3.1).

/** UC15 8A2: same reporter, same sender address, same subject (case-insensitive, trimmed). */
export const emailReportDupKey = (reporter: string, sender: string, subject: string) =>
  ['email', reporter, sender.trim().toLowerCase(), subject.trim().toLowerCase()].join('|')

/** UC29 6A2: same reporter, type, number, time (to the minute, UTC), and description. */
export const incidentDupKey = (reporter: string, type: string, phone: string | null, occurredAtIso: string, description: string) =>
  ['incident', reporter, type, phone ?? '', occurredAtIso.slice(0, 16), description.trim()].join('|')
