# PhishGuard UI Prototype

Interactive, clickable prototype for the CSIT 416 PhishGuard Use Case Specification (UC1 to UC35).
See `CLAUDE.md` for scope and conventions.

It runs in two modes:

| Mode | How | Data |
| --- | --- | --- |
| **Mock** (default, GitHub Pages) | `npm run dev` | In memory, from `src/store/seed.ts`; resets on reload |
| **Full** (local backend) | `.env.local` + `npm run dev:full` | SQLite file `data/phishguard.db` on your machine; survives reloads and role switches |

## Run

```
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/ (works from any path, uses HashRouter)
npm run lint
```

## Run with the local backend (full mode)

Needs Node.js 22.13 or newer (SQLite is built into Node; nothing else to install).

```
npm install
cp .env.example .env.local   # sets VITE_USE_BACKEND=true and the API port
npm run db:seed              # builds data/phishguard.db from the seed data (run again any time to start fresh)
npm run dev:full             # app on http://localhost:5173 + API on http://127.0.0.1:8787
```

- The database file is local to each developer and never committed. Everyone gets the same starting data from `npm run db:seed`.
- If the server is not running, the app falls back to mock mode (a warning appears in the browser console).
- Demo Controls shows which mode is active; **Reset demo data** re-seeds the database in full mode.
- Optional: open `data/phishguard.db` in [DB Browser for SQLite](https://sqlitebrowser.org/) to show the tables.
- Delete `.env.local` (or set `VITE_USE_BACKEND=false`) to go back to mock mode.

Backend checks: `npm run typecheck:server` and `npm run test:api`. How the code is organized: `docs/backend-conventions.md`.

## Demo tips

- **Sign in:** use the *Demo sign-in* buttons on the login page, then the **Viewing as** switcher in the top bar to change roles without losing data.
- **Mock mode: reloading the page resets all data** unless *Keep data in this browser* is on in Demo Controls. In full mode data is kept in the database.
- **Two tabs, two users (full mode):** each tab keeps its own sign-in, so two officers can classify the same report and see the real "already classified" conflict.
- **Demo Controls** (bottom right, or Ctrl+Shift+D): slow service, service unavailable, one-shot save/notification failures, partial purge failure, reset data.
- **Seeded alternate paths:**
  - Report `40319233` is "already classified" by another officer (UC19).
  - Incident `52044951` is being reviewed by another officer (UC30).
  - Account `hsato` is under access review by another admin (UC34).
  - Activity `LOG-20110` is already flagged (UC35).
  - Jamie Morales already has a certificate for *Phishing Fundamentals* (UC33).
  - Imensah and jmorales already have *Remedial: Spotting Lookalike Domains* (UC22).
  - The *Archived Interns* group has no active users (UC21).
- **Mock verdicts:** blocklisted domains, raw IP hosts, URL shorteners, and lookalikes (`paypa1`, `rnicrosoft`, `montclair-edu`) are malicious. The Scan Attachment page has sample-file buttons.
- **Credential prompt (UC3):** any password works except `wrong`.
- **Awareness landing page:** `#/aware/PT-301`.
