// Request helpers for routes.

import type { Context } from 'hono'
import { badRequest } from './errors'

/** Parse the JSON body before opening a transaction (tx() is synchronous). */
export async function body<T>(c: Context): Promise<T> {
  try {
    return (await c.req.json()) as T
  } catch {
    throw badRequest('The request body must be JSON.')
  }
}

/** Throw a VALIDATION error with the validator's exact message when it fails. */
export function check(result: string | null, field?: string) {
  if (result) throw badRequest(result, field)
}
