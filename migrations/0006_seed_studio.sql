-- 0006: the owner's 2026-12-28 pricing — four tiers (free / pro / studio /
-- credit pack), no lifetime. Studio takes over lifetime's limits; the intro
-- price is $2 for Pro's first month (coupon $2.99 off the $4.99 monthly).
-- Pro and pro-annual products are reused from 0005.
INSERT INTO sell_products (tier_id, mode, product_id) VALUES
  ('studio', 'test', 'PROD_0EiVA28Jr3ZLyswXalBhmu'),
  ('studio', 'live', 'PROD_0EiVA28Jr3ZLyswXalBhmu'),
  ('studio-annual', 'test', 'PROD_0yW2j26SQ1wNgq2kaIhBOi'),
  ('studio-annual', 'live', 'PROD_0yW2j26SQ1wNgq2kaIhBOi'),
  ('credits', 'test', 'PROD_2SRemScJoyBhrUdljNxRww'),
  ('credits', 'live', 'PROD_2SRemScJoyBhrUdljNxRww')
ON CONFLICT (tier_id, mode) DO UPDATE SET product_id = excluded.product_id;

-- The lifetime product leaves the catalogue; nothing may charge it again.
DELETE FROM sell_products WHERE tier_id = 'lifetime';

-- The intro coupon: $2.99 off Pro's first monthly period ($4.99 -> $2.00).
INSERT INTO sell_config (key, value) VALUES
  ('coupon_test', 'CPN_6v0uyiqSo06dxnYS5ohjOA'),
  ('coupon_live', 'CPN_6v0uyiqSo06dxnYS5ohjOA')
ON CONFLICT (key) DO UPDATE SET value = excluded.value;
