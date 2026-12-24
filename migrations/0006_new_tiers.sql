-- The 2026-12-24 offer decision (orq_r1l4md1bde): Studio monthly + yearly and
-- the one-time Credit Pack join the catalog; Pro yearly is repriced to a NEW
-- product ($39 -> $49, a price is never edited in place); the Lifetime license
-- and the $3.99-off ($1-first-month) coupon are retired. Ids printed by
-- scripts/waffo-setup.mjs from the site's one Waffo store; products are store
-- wide, so the same id is seeded for both modes until live keys arrive.
INSERT INTO sell_products (tier_id, mode, product_id, updated_at) VALUES
  ('pro', 'test', 'PROD_5PT1nJdD0caRQeeQjp52VG', strftime('%s','now')),
  ('pro', 'live', 'PROD_5PT1nJdD0caRQeeQjp52VG', strftime('%s','now')),
  ('pro-annual', 'test', 'PROD_2tZgKhZGiagey15PteoSmm', strftime('%s','now')),
  ('pro-annual', 'live', 'PROD_2tZgKhZGiagey15PteoSmm', strftime('%s','now')),
  ('studio', 'test', 'PROD_2FVw17qLj7GBdhLwOid9H2', strftime('%s','now')),
  ('studio', 'live', 'PROD_2FVw17qLj7GBdhLwOid9H2', strftime('%s','now')),
  ('studio-annual', 'test', 'PROD_4XwR7cIh2Xoc7WcGtnzm1g', strftime('%s','now')),
  ('studio-annual', 'live', 'PROD_4XwR7cIh2Xoc7WcGtnzm1g', strftime('%s','now')),
  ('credit-pack', 'test', 'PROD_77CdE8jhydYx6omTJ1kGfk', strftime('%s','now')),
  ('credit-pack', 'live', 'PROD_77CdE8jhydYx6omTJ1kGfk', strftime('%s','now'))
ON CONFLICT (tier_id, mode) DO UPDATE
  SET product_id = excluded.product_id, updated_at = excluded.updated_at;

-- The retired tiers and the old Pro-yearly product leave the registry, so the
-- checkout can no longer charge for them even if a stale link names them.
DELETE FROM sell_products WHERE tier_id = 'lifetime';
DELETE FROM sell_products WHERE product_id = 'PROD_36WXn1g8zClrhlYg2mmUKJ';
DELETE FROM sell_products WHERE product_id = 'PROD_3gh9Z6uzXR3h9uaaXdZfjj';

-- The new intro coupon: $2.99 off Pro's first monthly period ($4.99 -> $2),
-- replacing the retired $3.99-off coupon under the keys checkout reads.
INSERT INTO sell_config (key, value, updated_at) VALUES
  ('coupon_test', 'CPN_5tsryzmhZOGkgAIvuJun9t', strftime('%s','now')),
  ('coupon_live', 'CPN_5tsryzmhZOGkgAIvuJun9t', strftime('%s','now'))
ON CONFLICT (key) DO UPDATE
  SET value = excluded.value, updated_at = excluded.updated_at;
