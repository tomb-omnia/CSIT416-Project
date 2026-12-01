// Contracts for UC25 Publish Phishing/Scam Bulletin Notice.

import type { NotifyOption } from './common'

export interface BulletinInput {
  headline: string
  threatType: string
  lookFor: string
  whatToDo: string
  sampleSender: string
  sampleSubject: string
  sampleLink: string
  /** End of the chosen expiration day, as an ISO instant. */
  expiresAt: string
  banner: boolean
}

/** UC25 8A1: save (or update) a draft without publishing. */
export interface SaveBulletinDraftArgs extends BulletinInput {
  id?: string
}

export interface PublishBulletinArgs extends BulletinInput, NotifyOption {
  /** Publishing an existing draft. */
  id?: string
  /** Opened from a UC27 investigation: adds a timeline entry to that case. */
  caseId?: string
}

export interface RetireBulletinArgs {
  id: string
}

export const BULLETIN_MESSAGES = {
  draftUnavailable: 'This draft is no longer available.',
} as const
