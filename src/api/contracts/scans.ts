// Contracts for UC16 Scan Link and UC17 Scan Attachments. The verdict comes from the mock rules
// (src/store/mockRules.ts); the server runs them against its blocklist and stores the record.

import type { FileVerdict, LinkVerdict } from '../../store/mockRules'

export interface ScanLinkArgs {
  url: string
}
export type ScanLinkResult = LinkVerdict

/** Only the file's name and size: file contents never leave the browser (CLAUDE.md Section 3.1). */
export interface ScanAttachmentArgs {
  name: string
  size: number
}
export type ScanAttachmentResult = FileVerdict
