# Backend Upgrades Review (`feat/backend-upgrades`)

## 1. Overview

This document summarizes everything built and changed on branch **`feat/backend-upgrades`** (42 staged files: `+1782 / -151` lines; `main` is untouched).

Three interconnected upgrades were implemented to make full use of the local Hono + SQLite backend while preserving **GitHub Pages mock-mode parity** and all **35 use cases (UC1–UC35)**:

1. **Real Password Authentication, Server Sessions & UC4 Policy Enforcement**: Salted `scrypt` password hashing, SQLite-backed per-tab Bearer sessions, sliding `sessionTimeoutMinutes` expiry, automatic `failedAttempts` account lockout with audit/activity/notification writes, real admin password verification in UC3, session revocation on Deactivate/Delete, and single-use UC2 password recovery tokens.
2. **Real-Time Multi-Window Sync via Server-Sent Events (SSE)**: A `GET /api/events` SSE stream backed by an in-process pub/sub bus that broadcasts snapshot version bumps immediately after SQLite `tx()` commits, keeping side-by-side browser windows synchronized automatically with a `Live` indicator in the top bar.
3. **DB-Backed User Inbox (`/inbox`) & Live Phishing Test Tracking**: A split-pane User Inbox backed by `inbox_messages` in SQLite that ties UC2 (recovery emails), UC15 (email reporting), UC18 (malicious email purging), UC21 (phishing test delivery), and UC24 (live opened/clicked/reported analytics) into a single end-to-end backend lifecycle.

---

## 2. Exact File-by-File Changelog

### Database & Shared Types
- **[NEW] `server/migrations/002_backend_features.sql`**: Adds `user_credentials` (salted `scrypt` hash, `failed_attempts`, `locked_at`), `sessions` (per-tab tokens, `last_seen_at`, `expires_at`), `reset_tokens` (single-use 30-min UC2 recovery tokens), and `inbox_messages` (mapped into `DemoState.inbox`). (`001_init.sql` left untouched.)
- **[MODIFY] `src/store/types.ts`**: Adds `InboxMessageKind`, `InboxMessage`, and `inbox: InboxMessage[]` on `DemoState`.
- **[MODIFY] `src/store/seed.ts`**: Exports `DEMO_PASSWORD = 'PhishGuard2026!'` and seeds initial inbox messages (normal org notices, a `PT-301` simulated phishing test email, and suspicious emails linked to `M1`/`M3` mailboxes).
- **[MODIFY] `server/seed.ts`**: Clears `sessions`, `reset_tokens`, and `user_credentials` on seed and populates `user_credentials` for every seeded user using a precomputed `scrypt` hash of `DEMO_PASSWORD`.
- **[MODIFY] `server/tables/incidents.ts`**: Defines `inboxTable` (`inbox_messages`) with per-user visibility filtering (`recipient === viewer.username && !purged`).
- **[MODIFY] `server/tables/index.ts`**: Registers `inboxTable` in `TABLES` so snapshot loading, seeding, and round-trip tests cover `inbox`.

### Backend Auth, Sessions & Lockout
- **[NEW] `server/lib/crypto.ts`**: Implements `hashPassword()`, `verifyPassword()` (`scryptSync` + `timingSafeEqual`), and `randomToken()` (`randomBytes(32)`) using Node's built-in `node:crypto`.
- **[MODIFY] `server/lib/errors.ts`**: Adds `unauthorized()` (`401 UNAUTHENTICATED`) error helper.
- **[MODIFY] `server/auth.ts`**: Adds `createSession()`, `revokeSession()`, and `revokeUserSessions()`. Updates `viewerMiddleware(db)` to validate `Authorization: Bearer <token>` sessions against `sessions` + `policies.sessionTimeoutMinutes` + `status === 'Active'`, while keeping `X-Demo-User` fallback for the loopback API test harness.
- **[MODIFY] `server/routes/auth.ts`**:
  - `POST /api/auth/login`: Supports Demo sign-in buttons (issuing real SQLite sessions) and standard password verification with UC4 `failed_attempts` tracking, auto-lockout (`Account Locked` audit + admin notification), and `Failed Login` activity logs.
  - `POST /api/auth/switch-role` & `POST /api/auth/logout`: Issues/revokes server session rows and logs `Logout`.
  - `POST /api/auth/verify-password`: Verifies the caller's actual `scrypt` password for UC3.
  - `POST /api/auth/register` (UC1): Hashes and stores real passwords in `user_credentials`.
  - `POST /api/auth/request-reset` & `POST /api/auth/reset` (UC2): Generates single-use 30-min `reset_tokens`, delivers a recovery email to `inbox_messages`, validates/consumes the token, resets `failed_attempts`, and updates the stored password hash.
- **[MODIFY] `server/routes/admin.ts`**: UC3 `deactivate` and `delete` call `revokeUserSessions()` immediately (and delete credentials on delete); `reactivate` resets `failed_attempts = 0` and `locked_at = NULL`.

### Backend SSE Real-Time Sync
- **[NEW] `server/lib/events.ts`**: In-process pub/sub bus (`subscribeStateChanges`, `publishStateChange`) for version updates.
- **[MODIFY] `server/db.ts`**: Updates `bumpVersion(db)` to return the new version and calls `publishStateChange(version)` inside `tx()` **only after** `COMMIT` succeeds (never on rollback).
- **[MODIFY] `server/index.ts`**: Mounts `GET /api/events` (before `viewerMiddleware`) using Hono's `streamSSE`, subscribing before sending the initial `connected` event, emitting `sync` events with `{ version }`, sending 25s heartbeat pings, and cleaning up on abort/disconnect.

### Backend Inbox & Phishing Tracking
- **[NEW] `server/routes/inbox.ts`**: Implements `/api/inbox/read` (marks read + sets `opened: true` for phishing tests), `/api/inbox/click` (marks `opened: true, clicked: true`, logs `Phishing Test Clicked`, returns `testId` or `resetToken`), and `/api/inbox/report` (marks `reported: true` on simulated tests or creates a real UC15 report + `mailbox` row + CSO notification for suspicious/normal emails).
- **[MODIFY] `server/routes/index.ts`**: Mounts `/api/inbox`.
- **[MODIFY] `server/routes/tests.ts`**: UC21 `Send Now` delivers `phishing_test` rows to `inbox_messages` for every active recipient in the selected groups.
- **[MODIFY] `server/routes/purge.ts`**: UC18 purge marks matching `inbox_messages` rows `purged = 1` (by `mailbox_id` or `sender + subject`) so purged messages vanish from recipients' inboxes.

### Frontend Data Layer & Store
- **[MODIFY] `src/api/client.ts`**: Replaces `X-Demo-User` with `Authorization: Bearer <token>` (`setApiToken`) for browser requests.
- **[MODIFY] `src/api/contracts/auth.ts`**: Updates/adds contracts for `LoginArgs`/`LoginResult` (with token), `SwitchRoleArgs`, `VerifyPasswordArgs`, `RegisterArgs` (with `password`), `RequestResetArgs`/`RequestResetResult`, and `ResetPasswordArgs` (with `password` + `token`).
- **[MODIFY] `src/api/auth.ts`**: Adds `requestReset` and `verifyPassword` actions (with mock + backend parity) and updates `register` and `resetPassword`.
- **[NEW] `src/api/contracts/inbox.ts`**: Contracts for `markRead`, `clickLink`, and `reportEmail`.
- **[NEW] `src/api/inbox.ts`**: Dual-mode (`mock` + `backend`) inbox actions matching server logic.
- **[MODIFY] `src/api/tests.ts`**: Updates mock `tests.create` to deliver `inbox` messages to active recipients on `Send Now`.
- **[MODIFY] `src/api/purge.ts`**: Updates mock `purge.purgeEmails` to mark matching `d.inbox` items `purged = true`.
- **[MODIFY] `src/api/units.ts`**: Registers `inbox` in `units`.
- **[MODIFY] `src/store/DemoStore.tsx`**:
  - Stores per-tab Bearer token in `sessionStorage` (`phishguard-session-token`) and tracks `versionRef`.
  - Connects `EventSource('/api/events')` in backend mode, exposes `liveSync`, and automatically refreshes `GET /api/state` when a newer version arrives.
  - Handles `401 UNAUTHENTICATED` cleanly (logs out stale/revoked/expired tabs with a toast) and keeps `login`, `switchRole`, `logout`, and `resetDemo` aligned with server tokens.

### Frontend UI
- **[NEW] `src/features/email-defense/InboxPage.tsx`**: Split-pane **My Inbox** page with unread indicators, sender/subject/timestamp reading pane, interactive CTA buttons for simulated phishing tests and password recovery links, and one-click **Report Phishing**.
- **[MODIFY] `src/features/auth/LoginPage.tsx`**: Sends real `password` on form submit, displays server error messages (remaining attempts, lockout, deactivated), and displays the seeded password hint (`PhishGuard2026!`) in backend mode.
- **[MODIFY] `src/features/auth/RegisterPage.tsx`**: Passes `password` to `api.auth.register`.
- **[MODIFY] `src/features/auth/ResetPage.tsx`**: Wires Step 1 to `api.auth.requestReset` (passing `demoToken` into the recovery link) and Step 2 to `api.auth.resetPassword` with token error handling.
- **[MODIFY] `src/components/ui/Dialog.tsx`**: Adds async `onVerify` support to `CredentialConfirmDialog`.
- **[MODIFY] `src/features/admin/UsersPage.tsx`**: Wires `CredentialConfirmDialog` to `api.auth.verifyPassword` for real backend password verification.
- **[MODIFY] `src/components/layout/AppShell.tsx`**: Adds unread count badge on **My Inbox** in the sidebar and a **`Live`** / `Syncing…` status pill in the top bar (backend mode).
- **[MODIFY] `src/components/layout/nav.ts`**: Adds `My Inbox` (`/inbox`) to shared `Resources` navigation (also automatically available in `Ctrl+K` Command Palette).
- **[MODIFY] `src/features/dashboards/UserDashboard.tsx`**: Adds a **My Inbox** Quick Action tile with live unread count badge.
- **[MODIFY] `src/App.tsx`**: Registers the `/inbox` route for all signed-in roles.

### Tests & Documentation
- **[MODIFY] `server/test/foundation.test.ts`**: Adds `inbox` assertions to public and general-user snapshot visibility tests.
- **[MODIFY] `server/test/auth.test.ts`**: Adds tests for real `scrypt` login, Bearer session auth, UC4 failed-attempt lockout + audit + admin notification, UC3 reactivate unlock, `verify-password`, session expiration, and UC2 single-use reset token delivery & consumption.
- **[NEW] `server/test/inbox.test.ts`**: Tests UC21 test delivery to active recipients' inboxes, read/click/report tracking into `phishing_tests.results`, UC15 report creation from inbox, and UC18 purge removing messages from user inboxes.
- **[NEW] `server/test/sse.test.ts`**: Tests `tx()` post-commit broadcast (and rollback silence) plus live `GET /api/events` `connected` and `sync` SSE streaming.
- **[MODIFY] `docs/demo-notes.md`**: Documents the seeded password (`PhishGuard2026!`), lockout demo, two-window SSE sync, and live UC21 -> My Inbox -> UC24 walkthrough.

---

## 3. Key Design Decisions

- **Per-Tab Bearer Tokens (`sessionStorage`) instead of Cookies**: Standard browser cookies are shared across tabs on `localhost:5173`, which would overwrite sessions when switching roles in a two-window demo. Storing each tab's server-issued token in `sessionStorage` and sending `Authorization: Bearer <token>` lets two normal tabs hold two real, independent server sessions side-by-side.
- **Seeded Password (`PhishGuard2026!`) + Precomputed Test Hash**: All seeded accounts share `PhishGuard2026!`, hashed with `scrypt` once at module load in `server/seed.ts` so `seedDatabase()` stays fast across all 94 API tests while newly registered/reset accounts compute fresh per-user salts.
- **Post-Commit SSE Broadcasts**: `publishStateChange(version)` runs only after `COMMIT` succeeds in `tx()`, preventing clients from ever fetching uncommitted or rolled-back state.
- **Full Mock-Mode Parity**: Every new action (`inbox.*`, `auth.requestReset`, `auth.verifyPassword`, updated `tests.create` and `purge.purgeEmails`) works in both `mock` mode (GitHub Pages) and `backend` mode (local SQLite).

---

## 4. Verification Results

All automated checks passed after the final edit:

- `npm run lint` — **Passed** (0 errors, 0 warnings)
- `npx tsc -p tsconfig.app.json --noEmit` — **Passed**
- `npm run typecheck:server` — **Passed**
- `npm run test:api` — **94 / 94 tests passed** (`0` failed, `0` skipped)
- `npm run build` — **Passed** (`dist/` built cleanly)
- `npm run db:seed` — **Passed** (`data/phishguard.db`: 16 users, 12 reports, 70 audit entries, 75 activity entries)

---

## 5. How to Test Locally & Review Checklist

1. **Start full mode**:
   ```bash
   npm run db:seed
   npm run dev:full
   ```
2. **Two-Window SSE Live Sync**:
   - Open `http://localhost:5173` in **Window A** and sign in as `jmorales` with password `PhishGuard2026!`. Confirm the green **`Live`** badge appears in the top bar.
   - Open `http://localhost:5173` in **Window B** and use Demo sign-in for **Cybersecurity Officer** (`rokafor`).
3. **Live Phishing Test -> My Inbox -> UC24**:
   - In **Window B**, go to **Phishing Tests -> Create Phishing Test**, pick a template, select **All General Users**, and click **Send Now**.
   - Watch the unread badge and new email appear immediately in **Window A -> My Inbox**.
   - Click **Open link** (or **Report Phishing**) in Window A, then refresh/open the test's **Results** page in Window B to see live `Opened` / `Clicked` / `Reported` updates.
4. **Live Report & Purge**:
   - In **Window A -> My Inbox**, open `"Password expires today"` (`no-reply@rnicrosoft-support.net`) and click **Report Phishing**.
   - In **Window B -> Reported Emails / Purge Emails**, purge `M1` — watch the email vanish live from Window A's inbox.
5. **UC4 Lockout & UC3 Unlock**:
   - In a third tab, enter an active username (e.g., `bfinch`) with a wrong password 5 times -> account locks at 5 attempts, logs `Failed Login` + `Account Locked`, and notifies admins.
   - In **Site Administrator -> User Management**, reactivate the account (confirming with admin password `PhishGuard2026!`) and verify login works again.
6. **Commit your staged changes on `feat/backend-upgrades`**:
   - Note: `git commit` was left for you because GPG signing requires your interactive passphrase:
   ```bash
   git commit -m "Add real auth/sessions/lockout, SSE multi-window sync, and DB-backed user inbox"
   ```
