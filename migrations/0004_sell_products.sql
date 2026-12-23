-- Waffo selling registry: buyer accounts, the product/coupon ids the Worker
-- charges with per mode, and webhook dedup. Only new tables; the orders,
-- plans and session tables from 0003 are untouched.

-- The signed-in buyer (Google). Email + name only, kept while the account is open.
CREATE TABLE IF NOT EXISTS shipsite_users (
  google_sub TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  picture TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_email ON shipsite_users (email);

-- One row per tier the checkout can charge, per mode (test / live). Written by
-- scripts/waffo-setup.mjs after it creates or finds the products in the site's
-- one store; /api/pay/checkout and /api/pay/status read their ids here.
CREATE TABLE IF NOT EXISTS sell_products (
  tier_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  product_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (tier_id, mode)
);

-- Small key/value store for the checkout-side ids the Worker must not guess:
-- the intro coupon id (Waffo coupon, not a payment provider coupon), and the
-- store id mirror.
CREATE TABLE IF NOT EXISTS sell_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Webhook dedup: one row per processed provider event, keyed by the provider's
-- event id; a retry that replays the same id is acknowledged, not re-granted.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  order_ref TEXT,
  received_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_webhook_events_ref ON webhook_events (order_ref, kind);
