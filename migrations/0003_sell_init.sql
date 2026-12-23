-- Selling foundation: sessions, plan catalog, orders, usage counters, presets.
-- A previous plan abandoned its selling tables (orders/plans/sessions/users/
-- shipsite_sessions — all empty on preview and production, none referenced by
-- the shipped Worker); their names collide with the contract's shapes, so they
-- are dropped here and recreated to the contract.

DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS plans;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS shipsite_sessions;
DROP TABLE IF EXISTS shipsite_users;
DROP TABLE IF EXISTS usage_counters;
DROP TABLE IF EXISTS user_presets;

-- Sign-in sessions. The Worker issues an opaque token; only its SHA-256 is stored.
CREATE TABLE IF NOT EXISTS shipsite_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_sub TEXT NOT NULL,
  user_email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON shipsite_sessions (user_sub);

-- The backend contract's session table (kept in step; the Worker writes both).
CREATE TABLE IF NOT EXISTS sessions (
  session_token TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Plan catalog: one row per tier of the pricing contract, with its limits.
CREATE TABLE IF NOT EXISTS plans (
  plan_id TEXT PRIMARY KEY,
  price_usd REAL NOT NULL,
  billing_period TEXT,
  limits_json TEXT NOT NULL
);

-- One row per checkout, created before the buyer leaves for the provider and
-- updated by the verified webhook or the return's server-side check.
-- kept_path is the page the buyer bought from — the return sends them there.
CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  session_google_sub TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  billing_period TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  provider_session_id TEXT,
  waffo_receipt TEXT,
  amount_usd REAL,
  offer_id TEXT,
  kept_path TEXT,
  mode TEXT NOT NULL DEFAULT 'test',
  granted_at INTEGER,
  ended_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_google_sub ON orders (session_google_sub);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders (provider_session_id);

-- Per-account usage counters (kept for the contract; the tools run in-browser
-- and the free tier is unmetered, so the Worker writes no counter today).
CREATE TABLE IF NOT EXISTS usage_counters (
  google_sub TEXT NOT NULL,
  period TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (google_sub, period)
);

-- Account-saved boost presets (a Pro entitlement).
CREATE TABLE IF NOT EXISTS user_presets (
  google_sub TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  gain_pct INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (google_sub, id)
);

-- Plan catalog rows (INSERT OR IGNORE: re-running never overwrites).
INSERT OR IGNORE INTO plans (plan_id, price_usd, billing_period, limits_json) VALUES
  ('free', 0, NULL, '{"max_file_mb":100,"files_per_task":1,"audio_export":["mp3","wav"],"video_export":["mp4"],"keep_original_video_container":false,"saved_presets":0}'),
  ('pro', 4.99, 'month', '{"max_file_mb":2048,"files_per_task":10,"audio_export":["mp3","wav"],"video_export":["mp4"],"keep_original_video_container":true,"saved_presets":50}'),
  ('pro-annual', 39, 'year', '{"max_file_mb":2048,"files_per_task":10,"audio_export":["mp3","wav"],"video_export":["mp4"],"keep_original_video_container":true,"saved_presets":50}'),
  ('lifetime', 49, NULL, '{"max_file_mb":5120,"files_per_task":25,"audio_export":["mp3","wav"],"video_export":["mp4"],"keep_original_video_container":true,"saved_presets":50}');
