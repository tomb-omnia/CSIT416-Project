# CLAUDE.md: PhishGuard UI Prototype

This file guides Claude Code when working in this repository. Read it fully before writing code.

## 1. What this project is

PhishGuard is a cybersecurity compliance, education, and phishing defense platform designed by a CSIT 416 (IT Project Management) team at Montclair State University. The team's Use Case Specification Document (35 use cases, UC1 to UC35) describes the full system. Section 5 of that document, "UI Specifications (Prototype)", requires an **interactive, clickable prototype that simulates the look and feel of the final website**.

This repository is that prototype. Its audience is the instructor and classmates during a demo, so every use case should be reachable and demonstrable by clicking through the interface.

The prototype started as a frontend-only app with an in-memory mock store. It is now being extended with a **light backend and database** that runs locally, so that core data (users, reports, training, KB articles, logs) persists across reloads and between roles. The GitHub Pages site remains a frontend-only mockup. See Section 3.1 for the backend rules.

Source of truth: `project_docs/CSIT 416 - PhishGuard Use Cases.docx` (latest team version, all 35 UCs written, including UC25 to UC28). It replaces the earlier "Joshua Draft" PDF and the older `.docx` that lacked UC25 to UC28. `project_docs/` is gitignored, so each teammate keeps a local copy. When this file and the use case document disagree on a field rule or message string, follow the document, except where Section 9 below records a deliberate prototype decision.

## 2. The scope rule (most important section)

**Build the UI, back it with a light database, and simulate everything that would need outside services.**

Implement for real:
- Every screen, form, table, dialog, badge, and navigation path listed in Section 7.
- Live field validation and requirement messages (BLACK, then GREEN or RED), because the use cases specify this as visible UI behavior.
- Submit-time validation dialogs, confirmation dialogs, success messages, and error dialogs.
- Persistent data through the backend so a flow has a visible, lasting result: a submitted report appears in "My Reports" with "Pending Review", a classified report leaves the queue, a blocked domain appears in the blocklist, a role change shows in the user table, and these survive a page reload and show up when switching roles (full mode; mock mode keeps them in memory).
- CRUD for the core entities: users and roles, security policies and approved domains, reported emails, phone/text incidents, investigations, blocklist, KB articles and comments, training modules, assignments, question bank, certificates, checkup results, phishing tests, bulletins, advisories, notifications, audit log, and activity log.
- Audit log and activity log entries written by the backend (or the data layer) when a flow completes, so UC5 and UC35 reflect real activity.
- Role-based permission checks on the server for each endpoint, not only by hiding UI (login itself stays a mock, see Section 3.1).
- Role switching, so the demo can show each actor's dashboard.
- Simulated delays and outcomes (scanning spinners, "taking longer than expected" dialogs, Safe/Malicious verdicts) driven by deterministic mock rules.
- Client-side file downloads only where cheap and visible (CSV export for UC5 is fine; PDFs may be a stub, see below).

Still do NOT implement (keep these simulated):
- Real email sending, inbox integration, purging, or notifications delivery outside the app. In-app notifications stored in the database are fine.
- Real URL scanning, file hashing, malware analysis, DNS/MX lookups, or reputation checks. Keep using `mockRules.ts`.
- File uploads for UC17. Read only name, size, and type in the browser; never send file contents to the backend.
- Real authentication, MFA, password hashing, sessions, or tokens. Login stays a mock.
- Real PDF generation unless trivial. A "Download PDF" button may open a print-styled preview page or download a placeholder file; label it as simulated in code comments.
- Persistence in mock mode beyond the browser session. The existing optional `localStorage` toggle ("Keep data in this browser" in Demo Controls, wrapped in try/catch, with "Reset demo data") stays as is; it does nothing in full mode, where the database is the store.
- Hosting for the backend, or heavy infrastructure: no microservices, message queues, caching layers, containers, or paid services.

When unsure whether to build something, ask: "Would a person clicking through the demo notice it is missing?" If no, stub it.

## 3. Tech stack

Defaults chosen for a fast, free-to-host student prototype. Change only if the team decides otherwise.

- **Vite + React 18 + TypeScript**
- **React Router** using `HashRouter` (so it works on GitHub Pages with no server config)
- **Tailwind CSS** for styling
- **No state library.** One React context (`DemoStore`) holding app state plus actions. Actions call the data layer in `src/api/` (Section 3.1) instead of only mutating in-memory state.
- **No component library** required. If one is wanted, use headless primitives only (e.g. Radix Dialog) so the visual design stays the team's own.
- Icons: `lucide-react`.
- Charts (UC14, UC24 summaries): `recharts`, kept minimal.

Commands:
```
npm install
npm run dev        # local dev server
npm run build      # must pass before any task is considered done
npm run lint
npm run preview
```

### 3.1 Backend and database

**Decision: a local Node backend with SQLite, in this same repository.** The backend runs only on each developer's machine. Nothing backend related is hosted. The repository keeps being pushed to GitHub, and GitHub Pages keeps publishing the frontend as a mockup.

Two ways the app runs:

| Mode | Where | Data |
| --- | --- | --- |
| Full (backend) | Local machine, `npm run dev` + local server | SQLite file on that machine, built from the seed script |
| Mockup (mock mode) | GitHub Pages, or local without the flag | In-memory store from `seed.ts`, as before |

Stack:
- **Hono or Express** (TypeScript) in a `server/` folder at the repo root. Pick one and do not mix.
- **SQLite** through Node's built-in `node:sqlite` (Node 22.13+, where it no longer needs a flag; CI uses Node 22), so CI never compiles a native module. Use `better-sqlite3` or Drizzle only with a stated reason.
- **Vite dev proxy**: `vite.config.ts` forwards `/api/*` to the local server, so the frontend calls relative `/api/...` URLs and no CORS setup is needed.
- Scripts to add: a server dev script, a combined script that runs frontend and server together, and `db:seed` (rebuild the database from the seed data).

Database file rules:
- The SQLite file is **local to each developer and never committed**. Add `*.db`, `*.db-wal`, `*.db-journal`, `.env`, and `.env.local` to `.gitignore`.
- What is committed instead: the schema or migrations, and the seed script. Every developer gets identical starting data by running `db:seed`.
- Data that must exist for the demo goes into the seed script, not into someone's local database.
- Data is not shared between developers. That is expected; a shared live database would require hosting, which is out of scope.

Keeping the GitHub Pages deployment working:
- The Pages workflow (`.github/workflows/deploy.yml`) builds only `src/` into `dist/`. `server/` is never built or published, and it must stay that way.
- **Code in `src/` must never import from `server/`, `node:*` modules, or any database package.** `src/api/` talks to the backend only through `fetch('/api/...')`.
- **Mock mode is the default.** The backend is switched on only by `VITE_USE_BACKEND=true` in a local `.env.local`. CI has no such file, so the Pages build always runs in mock mode. If the flag is set but the server is unreachable, fall back to mock mode with a console warning instead of breaking the UI.
- CI runs `npm run lint` (`eslint .`) over the whole repo, so `eslint.config.js` needs a separate block for `server/**` with Node globals. Lint must pass for both `src/` and `server/`.
- Server code needs its own `tsconfig` (e.g. `server/tsconfig.json`); keep `tsconfig.app.json` including only `src`.
- Optional: add `paths-ignore: ['server/**']` to the workflow's push trigger so backend-only commits do not redeploy the site.

General rules:
- Keep it light: one local database, no hosted services, no Docker.
- All data access goes through `src/api/`, one module per area (e.g. `api/reports.ts`, `api/training.ts`), each with a backend implementation and a mock-mode implementation behind the same function signatures. Feature screens never call `fetch` directly.
- Share TypeScript types between frontend and backend through `src/store/types.ts`; the server imports them (type-only imports) rather than redefining entity shapes.
- Validation in `lib/validators.ts` stays the source of truth for UI messages. The server repeats the critical checks (lengths, uniqueness, role permissions) and returns errors the UI can map to the UC's exact strings. `validators.ts` must stay pure (no browser APIs) so the server can import it too.
- Uniqueness and duplicate checks (UC1 username/email, UC15 and UC29 duplicates, UC20 domain, UC21 test name) are enforced by the database (unique constraints), not only the client.
- Concurrency alternates (already classified, being reviewed by another officer or admin) should come from real record state where possible, with seeded conflict items kept for the demo.
- "Reset demo data" in Demo Controls re-runs the seed in full mode and resets the in-memory store in mock mode.
- Auth stays a mock in both modes (Demo Sign-in buttons and the any-credentials login from Section 6). The server trusts a role/user sent with each request; add an `// ASSUMPTION:` comment where this matters. No password hashing or tokens.
- Secrets: none are needed for a local SQLite backend. Commit a `.env.example` listing variable names (e.g. `VITE_USE_BACKEND`, server port), never `.env` or `.env.local`.
- Document local setup (install, seed, run both, enable the flag) in `README.md`.

## 4. Project structure

```
src/
  main.tsx, App.tsx          # router + providers
  store/
    DemoStore.tsx            # context, actions, demo controls state
    seed.ts                  # all mock data (users, reports, modules, tests, logs...)
    mockRules.ts             # deterministic scan / verify / score rules
  components/
    ui/                      # shared primitives (see Section 5)
    layout/                  # AppShell, Sidebar, TopBar, AccountMenu, NotificationBell
  features/
    auth/                    # UC1, UC2, login
    admin/                   # UC3, UC4, UC5, UC34, UC35
    knowledge-base/          # UC6, UC7, UC26
    training/                # UC8-UC14, UC22, UC23, UC33
    email-defense/           # UC15-UC20, UC31
    phishing-tests/          # UC21, UC24, awareness landing page
    incidents/               # UC27, UC29, UC30
    bulletins/               # UC25, UC28
    checkup/                 # UC32
  api/                       # data layer: one module per area, backend client setup, mock-mode fallback
  lib/
    validators.ts            # pure validation functions, one per field rule
    ids.ts                   # 8-digit report IDs, module IDs, cert IDs
server/                      # local backend only, never deployed: routes, schema/migrations, seed script, own tsconfig
.env.example                 # backend env var names, no real values
```

Put each use case's screen(s) in its feature folder and add a header comment naming the UC number(s) it covers, e.g. `// UC15 Report Suspicious Email`.

## 5. Shared UI conventions (from the use case document)

These patterns repeat across nearly every use case. Build them once as components and reuse them everywhere.

### 5.1 Requirement messages (`<RequirementField>`)
- Each input has a requirement message directly **below** it.
- States: **BLACK** (neutral, untouched), **GREEN** (all checks pass), **RED** (a check fails).
- On failure, the document usually **appends** a suffix to the message (e.g. `TOO SHORT`, `ALREADY IN USE`). Some use cases replace the message instead. Follow each UC's wording.
- A RED status "remains until the actor has corrected the deficiency": re-validate on every change.
- Validation runs on change (after first touch) and again on submit.

### 5.2 Failed submit (`<ValidationSummaryDialog>`)
When the actor submits with unmet requirements:
1. Submission is rejected.
2. A dialog lists the failing requirements in RED.
3. On dismiss, failing inputs get a RED outline and focus moves to the first failing field.

### 5.3 Confirmation patterns
- `<ConfirmDialog>`: YES/NO or Confirm/Cancel with the exact message text from the UC. Cancel keeps all entered data.
- `<TypeToConfirmDialog>`: UC18 requires typing `PURGE` in all caps; Confirm stays disabled until it matches, RED "Confirmation does not match" otherwise.
- `<CredentialConfirmDialog>`: UC3 requires re-entering the admin password. In the prototype, accept any non-empty value except the literal `wrong` (to demo rejection).
- Summary-of-changes dialog: UC4 lists each changed setting with old and new value before saving.

### 5.4 Async states
- Buttons that start a long operation (scan, verify, purge, generate) disable and grey out and show "Scanning…" / "Verifying Email Sender Please Wait…" etc.
- "Taking longer than expected" dialog: UC16 at 15 s, UC17 at 30 s. In the prototype, compress time (e.g. 1.5 to 3 s normal, and show the "longer" dialog only when the Demo Controls "slow service" toggle is on).

### 5.5 Colors and status
- Verdict colors: GREEN = safe / good / success, RED = malicious / failure / high risk, YELLOW = unable to verify / moderate risk.
- Success confirmations are GREEN banners or toasts using the exact UC string.
- `<StatusBadge>` values used across the doc: Pending Review, Under Review, Resolved, Classified - Phishing / Spam / Legitimate, Scheduled, Sent, Draft, Published, Awaiting Revision, Rejected, Not Started, In Progress, Completed, Issued, Active, Locked, Deactivated, Flagged for Investigation, Action Required.

### 5.6 Other shared pieces
- `<DataTable>` with search, filters, sortable columns, empty state message (each UC specifies its own, e.g. "No reports pending review at this time").
- `<Wizard>` / stepped form for long sequential flows (UC1, UC15, UC21, UC32).
- `<NotificationBell>` + Notifications page: many UCs end with "the user is notified". Push a mock notification into the target user's list so switching to that role shows it.
- 8-digit numeric Report IDs everywhere (UC15, UC29, UC30).

### 5.7 Copy rules
- Use the **exact** message strings from the use case document for requirement messages, errors, dialogs, and confirmations. Do not paraphrase them.
- Keep placeholder copy short and plain.
- Do not use em dashes in UI copy.
- Counts that can be 1 use "(s)" wording, e.g. "1 email(s) were removed from 4 mailbox(es)", even where the document string is plural.
- The app is presented as a finished product: no "Prototype" labels, use case numbers, alternate-course codes, or on-screen demo tips. Page headers have no UC badge. Exceptions: the Demo sign-in row, the Demo Controls panel, and the one About page note (Section 12). Feature names such as "Inbox Analysis Simulation" and "simulated phishing test" stay. Presenter hints go in `docs/demo-notes.md`.

## 6. Actors, roles, and navigation

Five actors from Section 2 of the document:

| Actor | Lands on | Primary areas |
| --- | --- | --- |
| Unregistered User | Login page | Register (UC1), Reset Password (UC2) |
| General User | User Dashboard | Training, reporting, scanning, KB, checkup, certificates |
| Training Coordinator | Training Management | Modules, assignments, deadlines, question bank, reports, test analysis |
| Cybersecurity Officer | Security Console | Report queue, incidents, purge, blocklist, phishing tests, KB approval, bulletins |
| Site Administrator | Administrator Dashboard | Users, policies, audit log, access review, activity logs |

Login page (no UC, but needed): username + password fields, "Register", and "Forgot Username or Password/Reset Password?" links, plus a clearly labeled **Demo sign-in** row with one button per role. Any username/password combination logs in as General User; demo buttons log in as the chosen role.

An **account menu** in the top bar (the user's initials and name) holds "Switch view", which lets the presenter jump between roles without logging out, and Log out. Sidebar items are filtered by role. Shared items (Knowledge Base, Notifications, Bulletins and Advisories) appear for every logged-in role.

Every sidebar link and dashboard tile must go to a working page. Do not add links to destinations that do not exist.

## 7. Screen inventory by use case

Format: route, then what must be on screen, then the rules and alternate states worth demoing. Field limits and messages come from the document; see the doc for full text where a message is abbreviated here.

### Authentication and account

**UC1 Register Account** `/register` (Unregistered User)
- Fields in order: Username, Organizational Email, Password, Confirm Password; "Create Account" button.
- Username: 2 to 20 chars, alphanumeric plus `-` `_`, unique. Suffixes: TOO LONG, TOO SHORT, INVALID CHARACTERS, ALREADY IN USE.
- Email: valid format, unique, domain on approved list (from UC4 store). Messages: "This email is already in use", "This email is not approved. Use your organizational email address.", INVALID EMAIL FORMAT.
- Password: 10 to 50 chars, no spaces. Suffixes: TOO SHORT, TOO LONG, SPACES NOT ALLOWED.
- Confirm: must match. Suffix: PASSWORDS DO NOT MATCH.
- Success: "Account Creation Successful! You may now log in", return to login. Add user to store as General User.

**UC2 Reset Password** `/reset` and `/reset/new` (General User, TC, CSO)
- Step 1: email field, "Recover Account". Always show the success message even if no account matches (security behavior, 3A2).
- Show a mock "Check your inbox" panel with a **simulated recovery link** button (stands in for the email) and a "Resend Link" button disabled for 45 seconds with a countdown.
- Step 2: new password + confirm with UC1 password rules, "Reset Password", success "Password Reset Successful.", then login.

### Site Administrator

**Administrator Dashboard** `/admin`: tiles for User Management, Security Policies, Audit Log, Flagged Audit Entries, Conduct Access Review, Monitor System Activity Logs.

**UC3 Manage User Account** `/admin/users`
- Searchable table: username, email, role, status (Active, Locked, Deactivated), last login.
- Empty search: "0 account(s) match $SEARCH_QUERY".
- Detail panel with actions "Manage Roles", "Reactivate Account", "Deactivate Account", "Delete Account"; unavailable ones greyed out.
- Role change: block changing own account; confirm "Change the role of X from A to B? YES / NO"; then CredentialConfirmDialog; then save, audit entry, notification to affected user.
- Delete and Deactivate use their own confirm dialogs (6A1, 6A2).

**UC4 Manage Security Policies** `/admin/policies`
- Sections with allowed range shown: Minimum Password Length (8 to 20), Failed login attempts before deactivation (5 to 10), Months of inactivity before deactivation (3 to 12), Session Timeout (15 min to 24 h), Approved Registration Domains (list with Add/Remove).
- Errors: "Enter a value between [minimum] and [maximum].", "At least one approved domain is required.", removal warning "Users with this domain will no longer be able to register. Existing accounts are not affected."
- "Save Policies" opens old/new summary dialog, "OK" saves, "Security policies updated successfully."
- Approved domains here feed UC1 email validation.

**UC5 Review Audit Log** `/admin/audit` and `/admin/audit/flagged`
- Table of 50 most recent entries, newest first: time, event type, actor username, affected account or setting.
- Filters: date range (max 90 days, end not in future, start on or before end), event type, username (2 to 25 chars). RED messages per 3A1 to 3A4. "Showing # records."
- Expandable row: full timestamp, actor and role, IP, event type, target, old/new values, result. "Flag Record" moves it to Flagged Audit Entries.
- "Export Entries" downloads a real CSV named `audit_log_[start]_[end].csv` and appends an export audit entry.

**UC34 Conduct Access Review** `/admin/access-review`
- Account list sorted alphabetically: username, role, status, last login. Search by username/email; filter by role, status, last login.
- Account detail: email, role, permissions of that role (static list per role), recent activity.
- "Begin Access Review" sets status Under Review (demo the "being reviewed by another Administrator" rejection on one seeded account).
- Classification: Access Approved / Access Modification Required / Further Investigation Required. Review Notes 20 to 1500 chars. YES/NO confirm. "Access Review Submitted Successfully."

**UC35 Monitor System Activity Logs** `/admin/activity`
- Table: Log ID, username, activity type, date/time, status; newest first. Search by username or Log ID; filter by type, date range, status.
- Detail: IP, success or failure. "Flag Activity" with reasons: Suspicious Login Activity, Repeated Failed Login Attempts, Unauthorized Access Attempt, Other Suspicious Activity. Notes 20 to 1500. Confirm dialog. "System Activity Flagged Successfully." Already-flagged state per 10A2.

### Knowledge Base (all logged-in roles)

**UC6 Search Knowledge Base** `/kb`, `/kb/:articleId`
- Portal: search bar, category list, Most Viewed, Recently Published.
- Results by relevance (simple keyword scoring over title, tags, body): title, category, summary, last updated. Empty: "No articles match [keywords]. Try different keywords or browse by category."
- Article page: full text, related articles, "Was this article helpful?" Yes/No (one rating per user), comment box (1 to 1,000 chars, not blank, profanity check against a tiny mock word list: "Submission of blacklisted words is not allowed.").
- General Users and Training Coordinators see Published articles only.

**UC26 Create Knowledge Base Article** `/kb/new` [see Section 8]

**UC7 Approve Knowledge Base Articles** `/kb/pending` (Cybersecurity Officer)
- Pending list, oldest first: name, short description, author, category, date submitted.
- Review view shows article as users will see it, author's submission notes, and "Approve", "Request Revision", "Reject".
- Approve: confirm "Publish [title] to the Knowledge Base?", then "Article published.", author notified.
- Request Revision: lightweight annotation UI (highlight, strikethrough, inline comment) plus remark up to 5000 chars. A simple version is fine: select text, choose highlight or strike, add a margin note.
- Reject: comment up to 5000 chars.

### Training (Training Coordinator unless noted)

**Training Management** `/training/manage`: tiles for Create Module, Assign Training, Targeted Training, Manage Deadlines, Question Bank, Compliance Report, Phishing Test Results.

**UC8 Create Training Modules** `/training/modules/new`
- Title 5 to 100, Description 20 to 500, Content with at least one section (section editor: add/remove/reorder sections, each with heading + body + optional quiz from question bank).
- Exact RED messages from 3A1 to 5C1. "Create Module", GREEN confirmation, "Done" back to Training Management.

**UC9 Assign Training** `/training/assign`
- Pick module, pick one or more active users (inactive users shown RED "Inactive User Account"), pick deadline (future date only: "Invalid Deadline. Please Select a Future Date").
- Confirmation screen with module, users, deadline. "Training Assigned Successfully". Assignment appears on those users' dashboards.

**UC10 Manage Training Completion Deadlines** `/training/deadlines`
- Assignment list with current deadlines; select one, pick new date, confirmation showing original and new; "Training Deadline Updated Successfully".

**UC11 Manage Question Bank** `/training/questions`
- Table of questions with Add, Edit, Delete. Form: question text (min 10 chars), answer choices (2 to 6), mark one correct. Messages: "Question Required", "Question Too Short", "Select Correct Answer", "Question Saved". Delete asks for confirmation.

**UC22 Assign Remedial Training** `/training/targeted?type=remedial`
- UC22 and UC23 share one "Targeted Training" page with a Remedial / Security Awareness switch (one sidebar item and one tile). `/training/remedial` and `/training/awareness` redirect to it, keeping any pre-selected users.
- User list with training status and recent phishing test results (failed tests highlighted). Select user(s), view history, pick a remedial module (title, description, est. time), optional future deadline, review, "Assign Training", "Remedial Training Successfully Assigned." Show the "already assigned" notice for one seeded user.

**UC23 Assign Security Awareness Training** `/training/targeted?type=awareness`
- Same assignment pattern as UC22 limited to security awareness modules; multi-select users, inactive users excluded with notice. Reuse UC9/UC22 components.

**UC14 Generate Compliance Report** `/training/reports`
- Report type, date range, users/groups. Generated report view: completion rate, overdue assignments, assessment scores (table + one small chart). "Download PDF" (simulated) and "Report Generated successfully".

**UC24 Analyze Phishing Test Results** `/phishing-tests/:id/results` (Training Coordinator and Cybersecurity Officer)
- Test picker. Overall numbers: received, opened, clicked/interacted, reported. Per-user table with failures highlighted and filters. "Generate Summary" shows failure rate summary and saves it. Shortcut button "Assign Remedial Training" pre-fills UC22 with failed users.

### General User training

**User Dashboard** `/home`: assigned training with deadlines, recent notifications, quick actions (Report Suspicious Email, Report Phone/Text Incident, Scan Link, Scan Attachment, Verify Email Sender, Personal Security Checkup), latest bulletin banner.

**UC12 Complete Learning Modules** `/my-training`, `/my-training/:moduleId`
- List with status Not Started / In Progress / Completed. Module player: one section at a time, "Next" disabled until the section's required activity is done, progress bar, "Finish Module", GREEN "training module completed successfully". Leaving mid-way marks In Progress.

**UC13 Complete Inbox Analysis Simulation** `/my-training/inbox-sim`
- Instructions, "Start Simulation", fake inbox (list + reading pane showing sender, subject, body, fake links/attachments with hover reveal). Each email gets "Phishing" or "Legitimate". Unanswered emails highlighted RED on submit ("Simulation Incomplete"). Score as percentage with explanation per wrong answer; offer retry on low score. Exit confirm "Are You Sure You Want to Exit?".
- Seed 8 to 10 emails with clear tells (lookalike domains, urgency, mismatched link text).

**UC33 Generate Training Certificates** `/my-training/:moduleId/certificate`, `/my-certificates`
- Completed modules GREEN, incomplete RED. Certificate preview card (name, module, completion date, issue date, issuing organization). "Confirm and Generate Certificate", "Training Certificate Generated Successfully.", "Download Certificate" (print-styled page or placeholder PDF), "View My Certificates". Show "Certificate Already Issued" state on a seeded module.

### Email defense

**UC15 Report Suspicious Email** `/report/email` (General User)
- Sequential fields: sender email (valid format), subject (1 to 100), header + body paste (50 to 1,500). Next step unlocks when the previous field is GREEN.
- Duplicate check on same sender + subject: "This email has already been reported. Our team is aware of the issue and is working on a resolution."
- Success: "Report submitted successfully. Your Report ID is (8-digit ID)." Report enters the CSO queue as Pending Review and shows on `/my-reports`.

**My Reports** `/my-reports`: the user's email (UC15) and phone/text (UC29) reports with ID, type, date, status, and classification when available.

**UC16 Scan Link** `/scan/link` (General User)
- URL field: must start with http:// or https://, valid URL, 10 to 1,000 chars. "Scan Link" greys out during scan.
- Mock rule (`mockRules.ts`): malicious if domain is on the blocklist (UC20), uses a raw IP host, a known shortener, or a seeded lookalike (e.g. `paypa1`, `rnicrosoft`, `montclair-edu`); otherwise safe.
- Safe: GREEN link + "SAFE LINK". Malicious: RED link + "MALICIOUS LINK - DO NOT OPEN" + "Report Link/Email" button that opens UC15 prefilled where possible.
- Saved to `/scan-history`.

**UC17 Scan Attachments** `/scan/attachment` (General User)
- File picker accepting .exe, .zip, .bat, .js, .html, .docx, .pdf; max 25 MB; not empty. Never upload anywhere: read only name, size, and type in the browser.
- Mock rule: malicious if name has a double extension (`invoice.pdf.exe`), is `.exe`/`.bat`/`.js`, or matches a seeded "known bad" name; "password-protected" if name contains `protected` or `encrypted`; else safe. Show a short explanation with the verdict.
- Saved to `/scan-history`.

**UC31 Verify Email Sender** `/verify-sender` (General User)
- Email field: valid format, no spaces, max 254 chars. "Verify Sender" disables during check.
- Results: "No Known threats detected" (GREEN), "Suspicious Sender" (RED, lookalike or nonexistent domain), "Known Malicious Sender" (RED, on blocklist), "Unable to Verify" (YELLOW). Short explanation. Saved to `/verification-history`.

**Security Console** `/security`: tiles for Reported Emails Queue, Incoming Incidents, Investigations, Purge Emails, Domain Blocklist, Phishing Tests, Pending Articles, Bulletins and Advisories.

**UC19 Classify Reported Emails** `/security/reports`
- Table of Pending Review reports, oldest first: Report ID, reporter, sender, subject, date reported, automated scan result.
- Detail: header, body, comments, links/files, scan results. Classification buttons Phishing / Spam / Legitimate (exactly one). Optional notes max 300 chars ("Save" disabled over limit). Review step, then "Save Classification".
- If Phishing: follow-up dialog "Purge this email" (opens UC18 prefilled), "Block the sender domain" (opens UC20 prefilled), "Ignore this email".
- Reporter gets notification: "Your Report (ID#) has been reviewed and classified as (classification). Thank you for using Phishguard".
- Demo "Already Classified, please refresh" on one seeded report.

**UC18 Purge Malicious Emails** `/security/purge`
- Search criteria (at least one): sender, domain, subject keyword, date range. Results table: sender, subject, date received, inbox count. Checkboxes + "Select All"; running totals of emails and inboxes affected.
- Reason 20 to 150 chars. "Purge" disabled until at least one selected. TypeToConfirmDialog with PURGE.
- Success: "Purge complete. X emails were removed from Y mailboxes". Linked reports become "Resolved, email has been purged". Demo control for partial failure (9A1) with "Try Again".

**UC20 Manage Domain Blocklist** `/security/blocklist`
- Table: domain, reason, date blocked, blocked by. Search above table ("No domains found" in RED).
- "Add Domain": domain 4 to 253 chars, no protocol, no spaces, not already listed; reason 50 to 150 chars; "Add to Existing Blocklist"; "The Domain has been Blocked".
- "Remove Domain" per row with confirm "Are you sure you want to remove X from the blocklist?".
- Blocklist feeds UC16, UC17, and UC31 mock rules.

**UC21 Create Phishing Test** `/phishing-tests`, `/phishing-tests/new` (Cybersecurity Officer)
- List page with status Scheduled / Sent / Draft.
- Form in order: test name (3 to 60, unique), template list with preview (fills subject), subject (1 to 150), user groups (at least one with active users, shows recipient total), Send Now or Schedule (future, within 90 days). "Launch Test" then confirm dialog with name, template, recipients, send time.
- Success: "Phishing test created. X recipients will receive the test." or "X recipients have received the test."
- **Awareness landing page** `/aware/:testId`: the page a recipient sees after clicking a test link ("This was a simulated phishing test" with tips). Link to it from the seeded test data so it can be shown in the demo.

### Incidents

**UC29 Report Phone/Text Phishing Incident** `/report/phone-text` (General User)
- Incident type Phone Call or Text Message (required). Phone number with 10 digits after stripping formatting, or "Unknown/Blocked Number" checkbox. Date/time not in future. Description 20 to 1500 (text message: paste the message; call: describe what was said). "Submit Report".
- Duplicate check, success "Report Submitted Successfully. Your Report ID is [REPORT_ID]." Appears in My Reports and the CSO incident queue.

**UC30 Review Incoming Incidents** `/security/incidents`
- Table newest first: Report ID, type, submitted, reporter, status. Search by 8-digit Report ID ("Invalid Report ID. Please enter an 8-digit Report ID.") or username; filter by type, date, status.
- Detail with evidence. "Begin Review" moves to Under Review (demo "being reviewed by another cybersecurity officer" on a seeded item). Notes 20 to 1500. Classification: Confirmed Phishing / Not Phishing / Needs further investigation. YES/NO confirm. Status becomes Resolved, or stays Under Review for further investigation. "Needs further investigation" offers a button to open a UC27 investigation.

**UC27 Investigate Phishing Incident** `/security/investigations` [see Section 8]

### Bulletins and checkup

**UC25 Publish Phishing/Scam Bulletin Notice** [see Section 8]
**UC28 Publish Cyber Security Advisories** [see Section 8]

**UC32 Complete Personal Security Checkup** `/checkup`, `/checkup/history` (General User)
- Intro with question count and estimated time, "Start Checkup". Four groups: password security, account protection, phishing awareness, device security (two multiple-choice questions each, as listed in the UC). One answer required per question.
- "Review Answers" summary, unanswered highlighted RED ("Checkup Incomplete. Please Answer All Required Questions."), "Submit Checkup", Cancel with YES/NO confirm.
- Score 0 to 100: 80 to 100 GREEN "Good Security Practices", 50 to 79 YELLOW "Moderate Security Risk", 0 to 49 RED "High Security Risk". Recommendations generated from weak answers (enable MFA, unique passwords, update devices, take phishing training with a link to My Training).
- "Personal Security Checkup Completed Successfully. Your Results Have Been Saved." History page lists past results.

## 8. UC25 to UC28 (originally extrapolated)

These were first built from the extrapolated specs below. The team has since written them (now in the `.docx`). The written flows are thinner than these specs, so the screens keep the extra fields and features below and add the document's flows on top: Cancel that discards changes, a review step before submitting, "Try Again" on save/publish failure, a "form could not be loaded" state (Demo Controls > Forms and records), UC25 bulletin drafts (Save Draft, and Cancel on the review step saves a draft per 8A1), and for UC27 an Evidence section, an incomplete-report notice, and a Record Findings form (findings required, status optional), which is the only place a case status changes besides Close Investigation. Where the document and the specs below conflict, the document wins.

**UC26 Create Knowledge Base Article** `/kb/new`, `/kb/my-articles`
- Actors (from doc): General User, Cybersecurity Officer, Training Coordinator.
- Trigger: actor selects "Write Article" in the Knowledge Base portal.
- Fields: Title (5 to 100), Category (select), Tags (up to 5), Short Summary (20 to 300), Body (rich text: headings, bold, lists, links; 100 to 20,000 chars), Submission Notes for reviewer (optional, max 1000).
- Requirement messages follow Section 5.1. "Save Draft" and "Submit for Review".
- On submit: status "Pending Review", appears in UC7 queue, message "Article submitted for review." Articles returned via UC7 show "Awaiting Revision" with the reviewer's annotations and can be edited and resubmitted.
- `/kb/my-articles` lists the author's articles with status badges.

**UC25 Publish Phishing/Scam Bulletin Notice** `/security/bulletins/new`, `/bulletins`
- Actor: Cybersecurity Officer. Purpose: a short, urgent alert about an active phishing or scam campaign targeting the organization.
- Fields: Headline (5 to 100), Threat type (Email, Text/SMS, Phone, Social Media, Other), What to look for (20 to 1000), What to do (20 to 1000), optional sample sender/subject/link (shown defanged, e.g. `hxxp://`), Expiration date (future, within 30 days), Show as dashboard banner (toggle).
- Preview, then "Publish Bulletin" with confirm "Publish this bulletin to all users?". Success "Bulletin published." Notify all users; banner appears on dashboards until expiration or until the CSO selects "Retire Bulletin".
- `/bulletins` (all roles): active bulletins first, then archived.

**UC28 Publish Cyber Security Advisories** `/security/advisories/new`, `/advisories`
- Actor: Cybersecurity Officer. Purpose: a longer, formal advisory about a vulnerability, threat, or policy change (contrast with UC25, which is a short campaign alert).
- Fields: Title (5 to 120), Severity (Low, Medium, High, Critical with color chips), Affected systems or audience (multi-select or free text), Summary (20 to 500), Details (rich text), Recommended Actions (one or more checklist items), Reference links (optional, valid URLs), Effective date.
- "Save Draft", "Preview", "Publish Advisory" with confirm. Success "Advisory published." Notify targeted roles. Optional "Require acknowledgment" toggle: users see an "I have read this advisory" button and the advisory page shows an acknowledgment count.
- `/advisories` (all roles): filter by severity and date.

**UC27 Investigate Phishing Incident** `/security/investigations`, `/security/investigations/:caseId`
- Actor: Cybersecurity Officer. Trigger: "Open Investigation" from UC19 (Phishing classification) or UC30 ("Needs further investigation"), or "New Investigation" on the list page.
- List: Case ID, title, severity, status (Open, In Progress, Contained, Closed), linked reports count, assigned officer, opened date.
- Case page sections: Summary (title, severity, description); Linked Reports (add by 8-digit Report ID, combining UC15 and UC29 reports); Indicators (sender addresses, domains, URLs, phone numbers, defanged); Affected Users (who received, clicked, or reported); Timeline (auto entries for every action plus manual notes 20 to 1500 chars); Actions panel with buttons that open existing flows prefilled: Purge Emails (UC18), Block Domain (UC20), Assign Remedial Training to affected users (UC22), Publish Bulletin (UC25).
- "Close Investigation" requires a resolution summary (50 to 1500) and a YES/NO confirm. On close, linked reports become Resolved and reporters are notified. Audit entry added.

## 9. Known inconsistencies in the document (prototype decisions)

Use these decisions so behavior is consistent. Flag them to the team; do not silently "fix" the document.

| Issue | Prototype decision |
| --- | --- |
| UC1 password is 10 to 50 chars; UC4 lets admin set minimum length 8 to 20 | Registration and reset use UC1 rules (10 to 50) by default; if the admin sets a min above 10 in UC4, use the higher value. |
| UC1 username is 2 to 20 chars; UC5 username filter allows 2 to 25 | Keep each as written; they are separate fields. |
| UC6 says comments 1 to 1,000 chars; 7A2 message says 2 to 1,000 | Validate 1 to 1,000 (not blank); show the 7A2 message text as written. |
| UC15 creates "Pending Review"; UC19 postconditions say "Completed - X" but step 7 says "Classified - X" | Use "Classified - Phishing / Spam / Legitimate". |
| UC3 role choices omit Site Administrator | Offer General User, Training Coordinator, Cybersecurity Officer only. |
| UC9 and UC10 refer to "C.O." for the Training Coordinator | Treat as Training Coordinator. |
| UC20 reason length stated as both 50 to 150 and 50 to 100 | Use 50 to 150. |
| UC2 references "UC1 checks 3a, 3b, 3c" | Apply all UC1 password and confirm-password rules. |
| No Login use case exists | Build a mock login page (Section 6). |
| UC15, UC17, UC29 name the General User as actor, but Knowledge Base articles (all roles) link to these flows | Every signed-in role can use Report Suspicious Email, Report Phone/Text Incident, My Reports, and Scan Attachment. Links inside articles must not lead to Access Denied. |
| Constraint: organizational email integration required for UC15 to UC20 | Simulated with seed data; note this on the About page. |

## 10. Mock data (`src/store/seed.ts`)

Seed enough data that every list, filter, and alternate state has something to show:
- ~15 users across all roles with mixed statuses (Active, Locked, Deactivated) and last-login dates. Approved domain: `montclair.edu` plus one extra (e.g. `example.org`) so domain removal can be demoed.
- 6 to 8 KB articles across categories, with 2 Pending Review and 1 Awaiting Revision.
- 5 training modules (2 remedial, 2 security awareness, 1 general), assignments in every status, 1 completed module without a certificate, 1 with a certificate already issued.
- 12 question bank items.
- 8 to 10 inbox simulation emails.
- 7 reported emails (Pending Review), 4 phone/text incidents, 1 open investigation. The oldest pending email comes from an unblocked domain and has a mailbox entry, so classify, block, and purge can be shown on it.
- 5 blocklisted domains.
- 3 phishing tests (Sent with results, Scheduled, Draft) with per-user outcomes.
- 1 active bulletin, 1 expired bulletin, 2 advisories of different severity.
- 60+ audit entries and 60+ activity log entries spanning 120 days so the 90-day filter matters.
- Seeded "conflict" items for the concurrency alternates (already classified, being reviewed by another officer or admin).

Use realistic but obviously fictional names. Never use real people's names (including team members) as seeded users other than on an About/Credits page.

## 11. Demo Controls

Add a small floating "Demo Controls" panel (toggle with a button in the corner or `Ctrl+Shift+D`) that lets the presenter force alternate courses without editing code:
- Slow service (triggers "taking longer than expected" dialogs)
- Service unavailable (scan, verify, purge, email service)
- Save failure (next save shows the UC's "could not be saved" dialog)
- Notification failure (shows "...but Some Notifications Could Not Be Sent")
- Reset demo data

Keep these as flags in `DemoStore`; feature code reads them in one helper (`simulate(operation)`) rather than sprinkling checks everywhere.

## 12. Visual design

- Clean, professional security-tool look: neutral surfaces, one accent color, plenty of spacing, readable 15 to 16 px body text.
- Reserve GREEN, RED, and YELLOW for their meanings in Section 5.5; do not use them as decoration.
- Desktop first (1280 px+), but layouts should not break at tablet width.
- Accessible basics: labels on every input, visible focus rings, dialogs trap focus and close on Escape, color is never the only signal (pair RED/GREEN with an icon or text).
- Two themes, switchable from the top bar, the login page, or the command palette: **Immersive** (default, dark "command center" look) and **Classic** (the original light look). The choice is stored per browser (`src/lib/theme.tsx`, localStorage in try/catch). Immersive is done in `src/index.css` by remapping Tailwind color variables under `[data-theme="immersive"]`, so pages keep using the normal `slate`, `accent`, `red`, `green`, `yellow` classes and need no per-page changes. Printing always uses the classic look.
- Immersive building blocks live in `src/components/ui/Immersive.tsx` (HeroPanel, PostureRing, StatTile with count-up, LiveFeed, spotlight hover) and `src/components/layout/CommandPalette.tsx` (Ctrl+K / Cmd+K). Feeds and gauges only show numbers derived from the store; never invent data for them.
- Motion stays subtle and every animation is switched off under `prefers-reduced-motion`.
- Include an About page with team credits and one quiet line: "PhishGuard runs on sample data. No real email is sent or scanned."

## 13. Working agreements for Claude

- Before building a screen, re-read that UC's section in the document (or the summary above) and use its exact strings.
- Build shared components (Section 5) first, then screens role by role: Auth, General User, Cybersecurity Officer, Training Coordinator, Site Administrator, then UC25 to UC28.
- Keep validators pure and in `lib/validators.ts` so rules are easy to audit against the document.
- Do not add dependencies beyond Section 3 without a stated reason.
- Backend code is allowed within the rules of Section 3.1. Never commit real API keys, passwords, or `.env` files; never hardcode secrets in source.
- Database schema changes go in migration files (or the backend's equivalent), not manual edits, and the seed script is updated in the same change.
- A task is done when: `npm run build` and `npm run lint` pass, the screen is reachable by clicking from the role's dashboard, its main success path and at least the main validation failures work, and no link on the screen is dead.
- When a requirement is ambiguous and not covered in Section 9, choose the simplest behavior consistent with neighboring use cases, add a `// ASSUMPTION:` comment, and list it in the task summary.
