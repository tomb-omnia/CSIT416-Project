-- PhishGuard local database, initial schema (CLAUDE.md Section 3.1).
-- One table per collection in src/store/types.ts. Small nested lists are JSON text columns.
-- Row order: SQLite rowid. Collections the app prepends to are read back with ORDER BY rowid DESC.
-- Actor and history columns (reporter, author, actor...) are plain text, not foreign keys, so
-- deleting a user (UC3) keeps the history readable, the same as the in-memory mock.

CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Site Administrator ---------------------------------------------------------------------------

CREATE TABLE users (
  username            TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  email               TEXT NOT NULL COLLATE NOCASE UNIQUE,            -- UC1 "already in use"
  role                TEXT NOT NULL CHECK (role IN ('general', 'trainer', 'officer', 'admin')),
  status              TEXT NOT NULL CHECK (status IN ('Active', 'Locked', 'Deactivated')),
  last_login          TEXT,
  user_group          TEXT NOT NULL,
  access_review       TEXT NOT NULL,
  review_locked_by    TEXT,                                           -- UC34 7A1 review lock
  access_review_notes TEXT                                            -- JSON
);
CREATE UNIQUE INDEX ux_users_username_nocase ON users (username COLLATE NOCASE); -- UC1 "ALREADY IN USE"

CREATE TABLE policies (
  id                      INTEGER PRIMARY KEY CHECK (id = 1),         -- single row
  min_password_length     INTEGER NOT NULL CHECK (min_password_length BETWEEN 8 AND 20),
  failed_attempts         INTEGER NOT NULL CHECK (failed_attempts BETWEEN 5 AND 10),
  inactivity_months       INTEGER NOT NULL CHECK (inactivity_months BETWEEN 3 AND 12),
  session_timeout_minutes INTEGER NOT NULL CHECK (session_timeout_minutes BETWEEN 15 AND 1440)
);

CREATE TABLE approved_domains (
  domain TEXT PRIMARY KEY COLLATE NOCASE
);

CREATE TABLE audit_log (
  id         TEXT PRIMARY KEY,
  time       TEXT NOT NULL,
  event_type TEXT NOT NULL,
  actor      TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  ip         TEXT NOT NULL,
  target     TEXT NOT NULL,
  old_value  TEXT,
  new_value  TEXT,
  result     TEXT NOT NULL CHECK (result IN ('Success', 'Failure')),
  flagged    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX ix_audit_time ON audit_log (time);

CREATE TABLE activity_log (
  id       TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  type     TEXT NOT NULL,
  time     TEXT NOT NULL,
  status   TEXT NOT NULL CHECK (status IN ('Success', 'Failure')),
  ip       TEXT NOT NULL,
  flag     TEXT                                                       -- JSON, UC35
);
CREATE INDEX ix_activity_time ON activity_log (time);

CREATE TABLE user_groups (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  members TEXT NOT NULL                                               -- JSON string[]
);

CREATE TABLE notifications (
  id        TEXT PRIMARY KEY,
  recipient TEXT NOT NULL,
  text      TEXT NOT NULL,
  at        TEXT NOT NULL,
  read      INTEGER NOT NULL DEFAULT 0,
  link      TEXT
);
CREATE INDEX ix_notifications_recipient ON notifications (recipient);

-- Knowledge base and bulletins -----------------------------------------------------------------

CREATE TABLE articles (
  id               TEXT PRIMARY KEY,
  title            TEXT NOT NULL,
  category         TEXT NOT NULL,
  tags             TEXT NOT NULL,                                     -- JSON string[]
  summary          TEXT NOT NULL,
  body             TEXT NOT NULL,
  author           TEXT NOT NULL,
  status           TEXT NOT NULL,
  submitted_at     TEXT,
  updated_at       TEXT NOT NULL,
  published_at     TEXT,
  views            INTEGER NOT NULL DEFAULT 0,
  submission_notes TEXT NOT NULL,
  comments         TEXT NOT NULL,                                     -- JSON
  review           TEXT,                                              -- JSON
  rejection        TEXT,                                              -- JSON
  approved_by      TEXT
);

CREATE TABLE article_ratings (                                       -- UC6 7A2: one rating per user
  article_id TEXT NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
  username   TEXT NOT NULL,
  rating     TEXT NOT NULL CHECK (rating IN ('yes', 'no')),
  PRIMARY KEY (article_id, username)
);

CREATE TABLE bulletins (
  id             TEXT PRIMARY KEY,
  headline       TEXT NOT NULL,
  threat_type    TEXT NOT NULL,
  look_for       TEXT NOT NULL,
  what_to_do     TEXT NOT NULL,
  sample_sender  TEXT NOT NULL,
  sample_subject TEXT NOT NULL,
  sample_link    TEXT NOT NULL,
  expires_at     TEXT NOT NULL,
  banner         INTEGER NOT NULL,
  published_at   TEXT NOT NULL,
  published_by   TEXT NOT NULL,
  retired        INTEGER NOT NULL DEFAULT 0,
  draft          INTEGER                                            -- UC25 8A1
);

CREATE TABLE advisories (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  severity        TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  audience        TEXT NOT NULL,                                      -- JSON string[]
  summary         TEXT NOT NULL,
  details         TEXT NOT NULL,
  actions         TEXT NOT NULL,                                      -- JSON string[]
  reference_links TEXT NOT NULL,                                      -- JSON string[]
  effective_date  TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('Draft', 'Published')),
  require_ack     INTEGER NOT NULL,
  published_at    TEXT,
  author          TEXT NOT NULL
);

CREATE TABLE advisory_acks (                                         -- UC28 "I have read this advisory"
  advisory_id TEXT NOT NULL REFERENCES advisories (id) ON DELETE CASCADE,
  username    TEXT NOT NULL,
  PRIMARY KEY (advisory_id, username)
);

-- Training -------------------------------------------------------------------------------------

CREATE TABLE questions (
  id      TEXT PRIMARY KEY,
  text    TEXT NOT NULL,
  choices TEXT NOT NULL,                                              -- JSON string[]
  correct INTEGER NOT NULL,
  topic   TEXT NOT NULL
);

CREATE TABLE modules (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('general', 'remedial', 'awareness')),
  est_minutes INTEGER NOT NULL,
  sections    TEXT NOT NULL,                                          -- JSON ModuleSection[]
  certifiable INTEGER NOT NULL,
  available   INTEGER NOT NULL,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE assignments (
  id            TEXT PRIMARY KEY,
  module_id     TEXT NOT NULL REFERENCES modules (id),
  username      TEXT NOT NULL,
  assigned_at   TEXT NOT NULL,
  assigned_by   TEXT NOT NULL,
  deadline      TEXT,
  status        TEXT NOT NULL CHECK (status IN ('Not Started', 'In Progress', 'Completed')),
  sections_done INTEGER NOT NULL DEFAULT 0,
  completed_at  TEXT,
  score         INTEGER
);
CREATE INDEX ix_assignments_user ON assignments (username);

CREATE TABLE certificates (
  id              TEXT PRIMARY KEY,
  username        TEXT NOT NULL,
  module_id       TEXT NOT NULL REFERENCES modules (id),
  assignment_id   TEXT NOT NULL,
  completion_date TEXT NOT NULL,
  issue_date      TEXT NOT NULL,
  UNIQUE (username, module_id)                                       -- UC33 "Certificate Already Issued"
);

CREATE TABLE sim_emails (
  id           TEXT PRIMARY KEY,
  from_name    TEXT NOT NULL,
  from_address TEXT NOT NULL,
  subject      TEXT NOT NULL,
  received     TEXT NOT NULL,
  body         TEXT NOT NULL,
  links        TEXT NOT NULL,                                         -- JSON
  attachments  TEXT NOT NULL,                                         -- JSON string[]
  is_phishing  INTEGER NOT NULL,
  explanation  TEXT NOT NULL
);

CREATE TABLE sim_results (
  id       TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  at       TEXT NOT NULL,
  score    INTEGER NOT NULL
);

CREATE TABLE compliance_reports (
  id           TEXT PRIMARY KEY,
  at           TEXT NOT NULL,
  generated_by TEXT NOT NULL,
  type         TEXT NOT NULL
);

CREATE TABLE checkups (
  id              TEXT PRIMARY KEY,
  username        TEXT NOT NULL,
  at              TEXT NOT NULL,
  score           INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  answers         TEXT NOT NULL,                                      -- JSON Record<string, number>
  recommendations TEXT NOT NULL                                       -- JSON string[]
);

-- Email defense, incidents, phishing tests ------------------------------------------------------

CREATE TABLE reports (                                               -- UC15 email reports + UC29 incidents
  id                TEXT PRIMARY KEY CHECK (length(id) = 8 AND id NOT GLOB '*[^0-9]*'),
  kind              TEXT NOT NULL CHECK (kind IN ('email', 'incident')),
  reporter          TEXT NOT NULL,
  submitted_at      TEXT NOT NULL,
  status            TEXT NOT NULL,
  dedupe_key        TEXT NOT NULL,                                    -- src/lib/dedupe.ts
  notes             TEXT,
  -- email (UC15, UC19)
  sender            TEXT,
  subject           TEXT,
  content           TEXT,
  scan              TEXT,
  classified_by     TEXT,
  classified_at     TEXT,
  conflict          INTEGER,                                          -- seeded UC19 3A1 alternate
  phishing_test_id  TEXT,
  -- incident (UC29, UC30)
  incident_type     TEXT,
  phone             TEXT,
  occurred_at       TEXT,
  description       TEXT,
  reviewer          TEXT,
  review_started_at TEXT,
  classification    TEXT,
  locked_by_other   TEXT,                                             -- seeded UC30 7A1 alternate
  evidence          TEXT,
  UNIQUE (kind, dedupe_key)                                          -- UC15 8A2, UC29 6A2
);
CREATE INDEX ix_reports_reporter ON reports (reporter);

CREATE TABLE scans (
  id       TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  kind     TEXT NOT NULL CHECK (kind IN ('Link', 'Attachment')),
  target   TEXT NOT NULL,
  verdict  TEXT NOT NULL,
  detail   TEXT NOT NULL,
  at       TEXT NOT NULL
);

CREATE TABLE verifications (
  id       TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  email    TEXT NOT NULL,
  result   TEXT NOT NULL,
  detail   TEXT NOT NULL,
  at       TEXT NOT NULL
);

CREATE TABLE blocklist (
  domain     TEXT PRIMARY KEY COLLATE NOCASE,                         -- UC20 "already listed"
  reason     TEXT NOT NULL,
  blocked_at TEXT NOT NULL,
  blocked_by TEXT NOT NULL
);

CREATE TABLE mailbox (                                               -- simulated org mailboxes for UC18
  id          TEXT PRIMARY KEY,
  sender      TEXT NOT NULL,
  subject     TEXT NOT NULL,
  received_at TEXT NOT NULL,
  inboxes     INTEGER NOT NULL,
  recipients  TEXT NOT NULL,                                          -- JSON string[]
  purged      INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE templates (
  id        TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  subject   TEXT NOT NULL,
  from_name TEXT NOT NULL,
  body      TEXT NOT NULL
);

CREATE TABLE phishing_tests (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL COLLATE NOCASE UNIQUE,                    -- UC21 unique test name
  template_id TEXT NOT NULL REFERENCES templates (id),
  subject     TEXT NOT NULL,
  group_ids   TEXT NOT NULL,                                          -- JSON string[]
  status      TEXT NOT NULL CHECK (status IN ('Scheduled', 'Sent', 'Draft')),
  send_at     TEXT NOT NULL,
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  results     TEXT NOT NULL,                                          -- JSON TestResult[]
  summaries   TEXT NOT NULL                                           -- JSON
);

CREATE TABLE investigations (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  severity       TEXT NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  description    TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('Open', 'In Progress', 'Contained', 'Closed')),
  report_ids     TEXT NOT NULL,                                       -- JSON string[]
  indicators     TEXT NOT NULL,                                       -- JSON
  affected_users TEXT NOT NULL,                                       -- JSON
  timeline       TEXT NOT NULL,                                       -- JSON
  assigned_to    TEXT NOT NULL,
  opened_at      TEXT NOT NULL,
  resolution     TEXT
);
