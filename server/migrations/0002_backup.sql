-- The outcome of the last backup to GitHub (server/src/backup.js). One row.
CREATE TABLE backup_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  at TEXT NOT NULL,             -- when the last run happened
  ok INTEGER NOT NULL,          -- 1 = it worked
  detail TEXT NOT NULL,         -- "3 files updated", "No changes", or the error
  last_success TEXT             -- when it last worked
);
