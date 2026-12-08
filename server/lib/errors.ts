// Error contract shared with src/api/client.ts: { error: { code, message, field? } }.
// `message` is the use case's exact string so the UI can show it verbatim.

import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ApiErrorCode } from '../../src/api/contracts/common'

export class ApiError extends Error {
  status: ContentfulStatusCode
  code: ApiErrorCode
  field?: string
  constructor(status: ContentfulStatusCode, code: ApiErrorCode, message: string, field?: string) {
    super(message)
    this.status = status
    this.code = code
    this.field = field
  }
}

export const badRequest = (message: string, field?: string) => new ApiError(400, 'VALIDATION', message, field)
export const unauthorized = (message = 'Please log in.') => new ApiError(401, 'UNAUTHENTICATED', message)
export const duplicate = (message: string, field?: string) => new ApiError(409, 'DUPLICATE', message, field)
export const conflict = (message: string) => new ApiError(409, 'CONFLICT', message)
export const forbidden = (message = 'You do not have permission to do that.') => new ApiError(403, 'FORBIDDEN', message)
export const notFound = (message = 'Record not found.') => new ApiError(404, 'NOT_FOUND', message)

/** SQLite UNIQUE / PRIMARY KEY violation (extended result codes 2067 and 1555). */
export function isUniqueViolation(e: unknown): boolean {
  const code = (e as { errcode?: number })?.errcode
  return code === 2067 || code === 1555
}

export function errorResponse(c: Context, e: unknown) {
  if (e instanceof ApiError) return c.json({ error: { code: e.code, message: e.message, field: e.field } }, e.status)
  if (isUniqueViolation(e)) return c.json({ error: { code: 'DUPLICATE', message: 'This record already exists.' } }, 409)
  console.error(e)
  return c.json({ error: { code: 'SERVER', message: 'The server could not complete the request.' } }, 500)
}
