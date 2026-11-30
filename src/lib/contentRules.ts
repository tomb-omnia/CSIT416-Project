// Field rules for UC26 articles, UC25 bulletins, and UC28 advisories. Pure, so the editor pages
// and the local backend (server/routes/{kb,bulletins,advisories}.ts) apply the same checks.

import type { Role, Severity } from '../store/types'
import { lengthBetween, optionalUrl, type Result } from './validators'

// ---------- UC26 Knowledge Base articles ----------

export const KB_CATEGORIES = ['Phishing', 'Account Security', 'Phone and Text', 'Devices', 'Reporting', 'Policies']

export interface ArticleFields {
  title: string
  category: string
  tags: string[]
  summary: string
  body: string
  notes: string
}

export function articleErrors(v: ArticleFields) {
  return {
    title: lengthBetween('Title', v.title, 5, 100),
    category: v.category ? null : 'Select a category.',
    tags: v.tags.length > 5 ? 'Use up to 5 tags.' : null,
    summary: lengthBetween('Short summary', v.summary, 20, 300),
    body: lengthBetween('Body', v.body, 100, 20000),
    notes: v.notes.length > 1000 ? 'Submission notes must not exceed 1,000 characters.' : null,
  }
}

/** ASSUMPTION: a draft only needs a valid title; full checks run on Submit for Review. */
export const articleDraftErrors = (v: Pick<ArticleFields, 'title'>) => ({ title: lengthBetween('Title', v.title, 5, 100) })

/** Article statuses the author may still edit (UC26, UC7 revision loop). */
export const EDITABLE_ARTICLE_STATUSES = ['Draft', 'Awaiting Revision']

// ---------- UC25 bulletins ----------

export const THREAT_TYPES = ['Email', 'Text/SMS', 'Phone', 'Social Media', 'Other']
const DAY = 86_400_000

export interface BulletinContentFields {
  headline: string
  lookFor: string
  whatToDo: string
  sampleLink: string
}

export function bulletinContentErrors(v: BulletinContentFields) {
  return {
    headline: lengthBetween('Headline', v.headline, 5, 100),
    lookFor: lengthBetween('What to look for', v.lookFor, 20, 1000),
    whatToDo: lengthBetween('What to do', v.whatToDo, 20, 1000),
    sampleLink: optionalUrl(v.sampleLink),
  }
}

/** Expiration as an ISO instant (end of the chosen day): future, within 30 days. */
export function bulletinExpiresError(expiresAtIso: string | null, now = Date.now()): Result {
  const t = expiresAtIso ? new Date(expiresAtIso).getTime() : NaN
  if (Number.isNaN(t)) return 'Select an expiration date.'
  if (t <= now) return 'The expiration date must be in the future.'
  // The page compares the start of the chosen day with now + 30 days; the end of that day can be up to a day later.
  if (t > now + 31 * DAY) return 'The expiration date must be within 30 days.'
  return null
}

// ---------- UC28 advisories ----------

export const SEVERITIES: Severity[] = ['Low', 'Medium', 'High', 'Critical']

/** Audience choices and the roles each one notifies. */
export const ADVISORY_AUDIENCES: { label: string; roles: Role[] }[] = [
  { label: 'All Users', roles: ['general', 'trainer', 'officer', 'admin'] },
  { label: 'General Users', roles: ['general'] },
  { label: 'Training Coordinators', roles: ['trainer'] },
  { label: 'Cybersecurity Officers', roles: ['officer'] },
  { label: 'Site Administrators', roles: ['admin'] },
]

export const audienceRoles = (audience: string[]): Role[] => [...new Set(ADVISORY_AUDIENCES.filter((a) => audience.includes(a.label)).flatMap((a) => a.roles))]

export interface AdvisoryFields {
  title: string
  audience: string[]
  summary: string
  details: string
  actions: string[]
  references: string[]
  /** Effective date: yyyy-mm-dd from the form, or an ISO instant from the API. */
  effective: string
}

const validDate = (v: string) => !!v && !Number.isNaN(new Date(v.length === 10 ? `${v}T00:00:00` : v).getTime())

export function advisoryErrors(v: AdvisoryFields) {
  return {
    title: lengthBetween('Title', v.title, 5, 120),
    audience: v.audience.length ? null : 'Select at least one audience.',
    summary: lengthBetween('Summary', v.summary, 20, 500),
    details: lengthBetween('Details', v.details, 20, 20000),
    actions: v.actions.some((x) => x.trim()) ? null : 'Add at least one recommended action.',
    references: v.references.map(optionalUrl).find(Boolean) ?? null,
    effective: validDate(v.effective) ? null : 'Select an effective date.',
  }
}

/** First failing message and its field, for server-side checks. */
export function firstError(errors: Record<string, Result>): { field: string; message: string } | null {
  for (const [field, message] of Object.entries(errors)) if (message) return { field, message }
  return null
}
