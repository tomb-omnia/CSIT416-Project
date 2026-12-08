-- PhishGuard local database: real auth/sessions/reset tokens + DB-backed user inbox.

CREATE TABLE user_credentials (
  username        TEXT PRIMARY KEY,
  password_hash   TEXT NOT NULL,
  salt            TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_at       TEXT,
  updated_at      TEXT NOT NULL
);

CREATE TABLE sessions (
  token        TEXT PRIMARY KEY,
  username     TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at   TEXT NOT NULL
);
CREATE INDEX ix_sessions_username ON sessions (username);

CREATE TABLE reset_tokens (
  token      TEXT PRIMARY KEY,
  username   TEXT NOT NULL,
  email      TEXT NOT NULL COLLATE NOCASE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT
);
CREATE INDEX ix_reset_tokens_email ON reset_tokens (email);

CREATE TABLE inbox_messages (
  id               TEXT PRIMARY KEY,
  recipient        TEXT NOT NULL,
  sender           TEXT NOT NULL,
  from_name        TEXT NOT NULL,
  subject          TEXT NOT NULL,
  body             TEXT NOT NULL,
  received_at      TEXT NOT NULL,
  read             INTEGER NOT NULL DEFAULT 0,
  kind             TEXT NOT NULL CHECK (kind IN ('normal', 'phishing_test', 'suspicious', 'system')),
  phishing_test_id TEXT,
  reset_token      TEXT,
  mailbox_id       TEXT,
  purged           INTEGER NOT NULL DEFAULT 0,
  reported_id      TEXT
);
CREATE INDEX ix_inbox_recipient ON inbox_messages (recipient);
