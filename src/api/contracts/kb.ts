// Contracts for UC6 Search Knowledge Base, UC26 Create Knowledge Base Article, UC7 Approve Articles.

import type { Annotation } from '../../store/types'
import type { NotifyOption } from './common'

export interface ArticleIdArgs {
  id: string
}

export interface RateArticleArgs {
  id: string
  rating: 'yes' | 'no'
}

export interface AddCommentArgs {
  id: string
  text: string
}

/** UC26: create (no id) or update one of your own Draft / Awaiting Revision articles. */
export interface SaveArticleArgs extends NotifyOption {
  id?: string
  title: string
  category: string
  tags: string[]
  summary: string
  body: string
  submissionNotes: string
  status: 'Draft' | 'Pending Review'
}

export type ReviewDecision = 'approve' | 'revise' | 'reject'

/** UC7: approve, request revision (annotations + remark), or reject (remark = comment). */
export interface ReviewArticleArgs extends NotifyOption {
  id: string
  decision: ReviewDecision
  annotations: Annotation[]
  remark: string
}

export const KB_MESSAGES = {
  unavailable: 'This article is no longer available.',
  // UC6 7A2
  alreadyRated: 'You have already rated this article.',
  // ASSUMPTION: UC7 gives no text for a submission another officer reviewed first.
  alreadyReviewed: 'This article has already been reviewed by another Cybersecurity Officer.',
  notEditable: (status: string) => `This article is ${status} and cannot be edited.`,
} as const
