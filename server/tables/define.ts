// Generic mapping between DemoState collections (src/store/types.ts) and SQLite tables.
// Each table module declares its columns once; seed.ts and snapshot.ts loop over the registry.
// Routes may use insertItem / loadItems / rowToItem, or write plain SQL directly.

import type { SQLInputValue } from 'node:sqlite'
import type { DemoState, User } from '../../src/store/types'
import type { DB } from '../db'

export type ColKind = 'text' | 'int' | 'bool' | 'json'

export interface Col {
  kind: ColKind
  /** SQL column name when it differs from snake_case(field), e.g. reserved words. */
  col?: string
  /** Optional field: SQL NULL <-> property absent. Without it, NULL <-> null. */
  opt?: boolean
}

/** Collections that are arrays in DemoState. */
export type ArrayCollection = { [K in keyof DemoState]: DemoState[K] extends unknown[] ? K : never }[keyof DemoState]
export type ItemOf<K extends ArrayCollection> = DemoState[K][number]

/** Who is reading. null = not logged in (public snapshot). */
export type Viewer = User | null

export interface TableDef<K extends ArrayCollection = ArrayCollection> {
  collection: K
  table: string
  /** 'prepend': the app adds new items at the front (read back ORDER BY rowid DESC). */
  order: 'append' | 'prepend'
  cols: Record<string, Col>
  /** Extra columns written on insert but not read back (e.g. reports.dedupe_key). */
  computed?: Record<string, (item: ItemOf<K>) => SQLInputValue>
  /** Override for union types whose optional fields depend on a discriminator. */
  fromRow?: (row: Record<string, unknown>) => ItemOf<K>
  /** Child tables: write after the row is inserted, and fill in after rows are loaded. */
  insertChildren?: (db: DB, item: ItemOf<K>) => void
  loadChildren?: (db: DB, items: ItemOf<K>[]) => void
  /** Role filter for GET /api/state. Default: admin sees everything, nobody else sees anything. */
  visible?: (items: ItemOf<K>[], viewer: Viewer) => ItemOf<K>[]
}

export const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const colName = (field: string, c: Col) => c.col ?? snake(field)

export function defineTable<K extends ArrayCollection>(def: TableDef<K>): TableDef<K> {
  return def
}

function toSql(kind: ColKind, v: unknown): SQLInputValue {
  if (v === undefined || v === null) return null
  switch (kind) {
    case 'bool':
      return v ? 1 : 0
    case 'json':
      return JSON.stringify(v)
    case 'int':
      return Number(v)
    default:
      return String(v)
  }
}

function fromSql(kind: ColKind, v: unknown): unknown {
  if (v === null || v === undefined) return null
  switch (kind) {
    case 'bool':
      return Number(v) === 1
    case 'json':
      return JSON.parse(String(v))
    case 'int':
      return Number(v)
    default:
      return String(v)
  }
}

/** Convert one SQL row to an app object using the column list. */
export function rowToItem<K extends ArrayCollection>(def: TableDef<K>, row: Record<string, unknown>): ItemOf<K> {
  if (def.fromRow) return def.fromRow(row)
  return mapRow(def.cols, row) as ItemOf<K>
}

/** Column-driven row mapping, exported for custom fromRow implementations. */
export function mapRow(cols: Record<string, Col>, row: Record<string, unknown>, only?: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [field, c] of Object.entries(cols)) {
    if (only && !only.includes(field)) continue
    const v = fromSql(c.kind, row[colName(field, c)])
    if (v === null && c.opt) continue
    out[field] = v
  }
  return out
}

/** INSERT one item (plus its child rows). */
export function insertItem<K extends ArrayCollection>(db: DB, def: TableDef<K>, item: ItemOf<K>) {
  const names: string[] = []
  const values: SQLInputValue[] = []
  const rec = item as Record<string, unknown>
  for (const [field, c] of Object.entries(def.cols)) {
    names.push(colName(field, c))
    values.push(toSql(c.kind, rec[field]))
  }
  for (const [name, fn] of Object.entries(def.computed ?? {})) {
    names.push(name)
    values.push(fn(item))
  }
  db.prepare(`INSERT INTO ${def.table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...values)
  def.insertChildren?.(db, item)
}

/** UPDATE the given fields of one row, located by a key column. Fields use app (camelCase) names. */
export function updateItem<K extends ArrayCollection>(db: DB, def: TableDef<K>, keyField: string, key: SQLInputValue, patch: Partial<ItemOf<K>>) {
  const sets: string[] = []
  const values: SQLInputValue[] = []
  for (const [field, v] of Object.entries(patch as Record<string, unknown>)) {
    const c = def.cols[field]
    if (!c) throw new Error(`updateItem: unknown field ${def.table}.${field}`)
    sets.push(`${colName(field, c)} = ?`)
    values.push(toSql(c.kind, v))
  }
  if (!sets.length) return 0
  const keyCol = colName(keyField, def.cols[keyField])
  return Number(db.prepare(`UPDATE ${def.table} SET ${sets.join(', ')} WHERE ${keyCol} = ?`).run(...values, key).changes)
}

/** Load every row of a table in app order. */
export function loadItems<K extends ArrayCollection>(db: DB, def: TableDef<K>, where = '', ...params: SQLInputValue[]): ItemOf<K>[] {
  const sql = `SELECT * FROM ${def.table} ${where ? `WHERE ${where}` : ''} ORDER BY rowid ${def.order === 'prepend' ? 'DESC' : 'ASC'}`
  const items = (db.prepare(sql).all(...params) as Record<string, unknown>[]).map((r) => rowToItem(def, r))
  def.loadChildren?.(db, items)
  return items
}

/** Insert a whole seeded collection so that reading it back reproduces the same order. */
export function insertCollection<K extends ArrayCollection>(db: DB, def: TableDef<K>, items: ItemOf<K>[]) {
  const ordered = def.order === 'prepend' ? [...items].reverse() : items
  for (const it of ordered) insertItem(db, def, it)
}
