-- Journal schema v1.

-- One row per ISO week. `doc` is the week JSON (src/week/format.js);
-- `version` implements optimistic concurrency (design.md C2).
CREATE TABLE weeks (
  id TEXT PRIMARY KEY,          -- '2026-W49'
  doc TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);

-- Signed-in devices. Only a SHA-256 of each session token is stored.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  label TEXT
);

-- Failed sign-in counters for rate limiting (per IP, and one global row).
CREATE TABLE login_failures (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
