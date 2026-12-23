-- Product and coupon ids made by scripts/waffo-setup.mjs in this site's one
-- Waffo store (STO_1brOQwrBbiBbVWrU9MEB81), each tagged with
-- shipsite_project_id = prj_a4a5b4b5-2f2 and its shipsite_tier_id, then
-- published (status active). The published ids serve both modes; the mode the
-- Worker charges with follows its keys, not a different product.
INSERT OR REPLACE INTO sell_products (tier_id, mode, product_id, updated_at) VALUES
  ('pro', 'test', 'PROD_5PT1nJdD0caRQeeQjp52VG', strftime('%s','now')),
  ('pro', 'live', 'PROD_5PT1nJdD0caRQeeQjp52VG', strftime('%s','now')),
  ('pro-annual', 'test', 'PROD_36WXn1g8zClrhlYg2mmUKJ', strftime('%s','now')),
  ('pro-annual', 'live', 'PROD_36WXn1g8zClrhlYg2mmUKJ', strftime('%s','now')),
  ('lifetime', 'test', 'PROD_3gh9Z6uzXR3h9uaaXdZfjj', strftime('%s','now')),
  ('lifetime', 'live', 'PROD_3gh9Z6uzXR3h9uaaXdZfjj', strftime('%s','now'));

-- The intro coupon ($3.99 off Pro's first monthly period, duration once),
-- applied server-side only when the buyer has never paid before.
INSERT OR REPLACE INTO sell_config (key, value, updated_at) VALUES
  ('coupon_test', 'CPN_73iWukzXw089ORFJHln3FK', strftime('%s','now')),
  ('coupon_live', 'CPN_73iWukzXw089ORFJHln3FK', strftime('%s','now')),
  ('waffo_store_id', 'STO_1brOQwrBbiBbVWrU9MEB81', strftime('%s','now'));
