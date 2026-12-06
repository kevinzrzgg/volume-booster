-- Anonymous, cookieless event log for the site's own measurement funnel
-- (task_start / task_complete / task_error / export / tool_job). The Worker
-- writes these rows from POST /api/_site/events; no file names, no visitor
-- identifiers — an in-memory attempt_id per page load is the only grouping.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  props TEXT,
  path TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name, created_at);
