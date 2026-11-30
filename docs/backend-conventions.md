# Backend conventions (local Hono + SQLite backend)

How data flows through PhishGuard now that a local backend exists. Read with `CLAUDE.md` Section 3.1.
The reference implementation is the email area: `src/api/email.ts`, `server/routes/email.ts`,
`server/test/email.test.ts`, and the pages `ReportEmailPage.tsx`, `ReportQueuePage.tsx`, `BlocklistPage.tsx`.

## Data flow

```
screen ──useApi()──> src/api/<unit>.ts ─mock───> mutate(draft)                 (in memory)
                                       └backend─> fetch('/api/<unit>/...') ─Vite proxy─> server/routes/<unit>.ts ─SQL─> data/phishguard.db
after a backend action: GET /api/state (filtered by role) replaces the whole DemoState
```

- Screens keep **reading** `state.x` from `useDemo()`. They never call `fetch` and never call `mutate`.
- Screens **write** only through `const api = useApi()` then `await api.<unit>.<action>(args)`.
- Mock mode (default, GitHub Pages) runs each action's `mock` implementation; full mode runs `backend`.

## Writing an action (src/api/<unit>.ts)

```ts
export const thing = {
  doIt: defineAction<DoItArgs, Created>({
    mock: (ctx, a) => {
      const me = requireMe(ctx)
      const s = ctx.getState()                 // latest state, not the render snapshot
      // 1. pre-checks: throw new ApiError('DUPLICATE' | 'CONFLICT' | 'VALIDATION' | 'NOT_FOUND', '<exact UC string>', field?)
      // 2. compute ids / timestamps here, BEFORE mutate (the updater can run later or twice)
      ctx.mutate((d) => { /* change d; pushAudit / pushNotification from store/draftHelpers */ })
      return { id }
    },
    backend: (a) => apiFetch<Created>('POST', '/api/thing/do-it', a),
  }),
}
```

- Argument and result types go in `src/api/contracts/<unit>.ts` (type-only, plus exact message constants). The server imports the same types.
- Actions that notify take `notify?: boolean` (`NotifyOption`). Pages keep calling `simulate('save')`, `simulate('notify')`, `simulate('scan')` etc. **before** the action, exactly as before, and pass `notify: notified`.
- `useApi()` refreshes the snapshot after every backend call (set `refresh: false` for fire-and-forget calls such as view counters), and also after `CONFLICT`, `DUPLICATE`, and `NOT_FOUND` errors.
- Mock and backend must behave the same: same checks, same error codes and messages, same records written.

## Writing a route (server/routes/<unit>.ts)

1. `const me = requireRole(c.var.viewer, 'officer')` (or `requireUser`). Roles mirror `src/App.tsx` route guards.
2. `const a = await body<Args>(c)` **before** `tx()`; `tx()` is synchronous, never `await` inside it.
3. Validate with `src/lib/validators.ts` via `check(V.something(...), 'field')` so the message is the UC's exact string.
4. Inside `tx(db, () => { ... })`:
   - pre-check for the UC message (`duplicate(msg, field)`, `conflict(msg)`, `notFound(msg)`), with the DB constraint as backstop;
   - for locks and "already done" states use a **conditional update** and check `changes`:
     `UPDATE ... SET ... WHERE id = ? AND status = 'Pending Review'` then `if (!changed) throw conflict(...)`;
   - write with `insertItem(db, table, item)` / `updateItem(...)` or plain SQL;
   - `writeAudit(...)`, `logActivity(...)`, and `if (a.notify !== false) notify(...)`.
5. Never throw after a write you want to keep inside the same `tx` (it rolls back). Commit, then throw (see `/reports/open`).
6. Ids: `nextId(db, table, column, prefix, width)` for sequences (`PT-304`), `newReportId(db)` for 8-digit report ids.
7. Return `c.json({ ok: true })` or `c.json<Created>({ id })`.

Error JSON is `{ error: { code, message, field? } }`; `src/api/client.ts` turns it into `ApiError`.

## Data model

- Schema: `server/migrations/001_init.sql`. Table mappings: `server/tables/*.ts` (columns, JSON / boolean / optional handling, row order, role filter `visible`).
- Schema changes go in a **new** migration file, never by editing an applied one, and `src/store/seed.ts` is updated in the same change. Reserved ranges: `1xx` admin/tests, `2xx` training, `3xx` incidents, `4xx` content/scans.
- `createSeed()` in `src/store/seed.ts` is the only seed data. The round-trip test fails if a column is missing.
- Role filters live on each table (`visible`). The foundation tests check what every role can and cannot see.

## Shared code rules

- `src/` never imports `server/`, `node:*`, or a database package. `server/` may import pure `src/` modules (`lib/*`, `store/types`, `store/seed`, `store/mockRules`, `api/contracts/*`). Those must not use `import.meta.env`, the DOM, or React.
- Frozen after Phase 0 (ask before editing): `src/lib/validators.ts`, `src/lib/ids.ts`, `src/lib/effects.ts`, `src/store/types.ts`, `src/store/DemoStore.tsx`, `src/api/{client,action,useApi,units,index}.ts`, `server/{db,index,auth,snapshot,seed}.ts`, `server/lib/*`, `server/tables/define.ts`, `server/routes/index.ts`, `server/migrations/001_init.sql`, `package.json`.
- New pure helpers go in new files (`src/lib/checkup.ts`, `src/lib/grading.ts`, `src/lib/messages/<area>.ts`).

## Done checklist for a unit

- [ ] Every `mutate(` in the unit's pages replaced by `api.<unit>.*` calls (`grep -rn "mutate(" src/features/<area>` is empty).
- [ ] Each route: role check, validators, UC strings, conditional updates for locks, audit / notify as the mock did.
- [ ] `server/test/<unit>.test.ts`: success, 403 for a wrong role, each DUPLICATE / CONFLICT / validation alternate, audit and notification rows.
- [ ] `npm run build`, `npm run lint`, `npm run typecheck:server`, `npm run test:api` all pass.
- [ ] Any `// ASSUMPTION:` added is listed in the hand-off summary.

## Running it

```
cp .env.example .env.local   # turns on full mode
npm run db:seed              # build data/phishguard.db from the seed
npm run dev:full             # app on :5173 + API on 127.0.0.1:8787
```

Without `.env.local` the app runs in mock mode exactly like the GitHub Pages site.
