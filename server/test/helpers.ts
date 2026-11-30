// Test helpers: a fresh in-memory database with the seed, and a tiny request wrapper around
// app.request() (no network, no port).

import { createSeed, DEMO_ACCOUNTS } from '../../src/store/seed'
import type { DemoState, Role } from '../../src/store/types'
import { openDatabase, type DB } from '../db'
import { createApp } from '../index'
import { seedDatabase } from '../seed'
import type { Snapshot } from '../snapshot'

export const AS: Record<Role, string> = DEMO_ACCOUNTS

export async function setup(seed: DemoState = createSeed()) {
  const db: DB = await openDatabase(':memory:')
  seedDatabase(db, seed)
  const app = createApp(db)

  async function call<T = unknown>(method: 'GET' | 'POST', path: string, user: string | null, body?: unknown) {
    const headers: Record<string, string> = {}
    if (user) headers['X-Demo-User'] = user
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const json = (await res.json()) as T & { error?: { code: string; message: string; field?: string } }
    return { status: res.status, json }
  }
  const post = <T = unknown>(path: string, user: string | null, body: unknown = {}) => call<T>('POST', path, user, body)
  const state = async (user: string | null) => (await call<Snapshot>('GET', '/api/state', user)).json.state

  /** Row count helper for asserting audit / notification writes. */
  const count = (sql: string, ...params: (string | number)[]) => (db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get(...params) as { n: number }).n

  return { db, app, seed, call, post, state, count }
}
