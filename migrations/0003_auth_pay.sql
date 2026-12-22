-- Auth, selling and order state (backend contract, migration 0003).
-- users: one row per Google identity that has signed in.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- sessions: buyer-cookie sessions (the Worker sets __Host-vb_session).
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
-- orders: one row per checkout this Worker started, bound before the redirect
-- to the buyer, project, store, tier, period, approved amount and currency.
-- provider_ref is the provider's own order id once a payment settles
-- (UNIQUE for dedup); the pending->paid flip is the idempotent grant.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  tier TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT '',
  amount_usd REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  provider TEXT NOT NULL DEFAULT 'waffo',
  provider_ref TEXT UNIQUE,
  store_id TEXT,
  project TEXT NOT NULL DEFAULT '',
  from_path TEXT,
  coupon_applied INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'test',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at);
-- plans: the buyer's active plan (one row per user; history lives in orders).
CREATE TABLE IF NOT EXISTS plans (
  user_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL,
  period TEXT NOT NULL,
  renews_at TEXT,
  source TEXT NOT NULL DEFAULT 'checkout',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Per-key rate-limit counters (contract's data store: contact 3/hour per IP).
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0
);
