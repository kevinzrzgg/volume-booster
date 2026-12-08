-- The owner's Studio inbox reads shipsite_contact_messages (plan backend
-- contract): id "msg_" + 16 hex, path, payload JSON with the form's fields,
-- created_at an ISO time. The earlier contact_messages table predates the
-- contract and is left in place for rows it already holds.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
