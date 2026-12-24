// One-shot setup for the owner's Waffo store: creates this site's products
// (one per paid tier of the pricing contract), tags each with the project id,
// publishes its production version, and makes the $2-first-month intro coupon
// restricted to the monthly subscription. Run again only by hand; the ids it
// prints go into migrations/0006_seed_new_tiers.sql and the Worker reads them
// from the sell_products / sell_config tables, never from literals.
//
//   node scripts/waffo-setup.mjs
//
// Needs SHIPSITE_SECRET_PAYMENT_TEST_* (or the live PAYMENT_* names) in the
// environment, plus SHIPSITE_PROJECT_ID and WAFFO_STORE_ID.
//
// Run history:
//   2026-12: pro / pro-annual / lifetime + $1-first-month coupon
//     (migrations/0005_seed_products.sql). The owner rejected lifetime
//     pricing afterwards (P25); nothing charges PROD_3gh9Z6uzXR3h9uaaXdZfjj
//     and no tier references it. Archive it by hand in the Waffo dashboard.
//   This run: studio / studio-annual / credits + the $2-first-month coupon
//     (the pro intro price the owner set; $4.99 -> $2.00, first period only).

import { WaffoPancake } from "@waffo/pancake-ts";

const PROJECT = process.env.SHIPSITE_PROJECT_ID || "";
const STORE = process.env.WAFFO_STORE_ID || "";
const merchantId =
  process.env.SHIPSITE_SECRET_PAYMENT_TEST_MERCHANT_ID ||
  process.env.SHIPSITE_SECRET_PAYMENT_MERCHANT_ID ||
  "";
const privateKey =
  process.env.SHIPSITE_SECRET_PAYMENT_TEST_PRIVATE_KEY ||
  process.env.SHIPSITE_SECRET_PAYMENT_PRIVATE_KEY ||
  "";
if (!PROJECT || !STORE || !merchantId || !privateKey) {
  console.error("missing SHIPSITE_PROJECT_ID, WAFFO_STORE_ID or the payment test keys");
  process.exit(1);
}

const client = new WaffoPancake({ merchantId, privateKey, environment: "test" });

// The pricing contract's paid tiers, one product each. Product ids are store
// wide: the same id serves the test preview and the live production checkout
// once its production version is published. pro and pro-annual already exist
// (0005); this run adds the tiers the owner's four-tier pricing needs.
const defs = [
  {
    tier: "studio",
    kind: "sub",
    name: `Volume Booster Studio monthly (${PROJECT})`,
    billingPeriod: "monthly",
    price: "9.99",
    description: "Volume Booster Studio plan, billed monthly",
  },
  {
    tier: "studio-annual",
    kind: "sub",
    name: `Volume Booster Studio yearly (${PROJECT})`,
    billingPeriod: "yearly",
    price: "89.00",
    description: "Volume Booster Studio plan, billed yearly",
  },
  {
    tier: "credits",
    kind: "onetime",
    name: `Volume Booster credit pack (${PROJECT})`,
    price: "9.00",
    description: "Volume Booster one-off credit pack, single payment",
  },
];

const products = {};
const published = {};
for (const d of defs) {
  const prices = { USD: { amount: d.price, taxCategory: "saas" } };
  const metadata = { shipsite_project_id: PROJECT, shipsite_tier_id: d.tier };
  let product;
  if (d.kind === "sub") {
    product = await client.subscriptionProducts.create({
      storeId: STORE,
      name: d.name,
      billingPeriod: d.billingPeriod,
      prices,
      description: d.description,
      metadata,
    });
  } else {
    product = await client.onetimeProducts.create({
      storeId: STORE,
      name: d.name,
      prices,
      description: d.description,
      metadata,
    });
  }
  const id = product?.product?.id ?? product?.id ?? "";
  if (!id) {
    console.error(`create failed for ${d.tier}: ${JSON.stringify(product).slice(0, 400)}`);
    process.exit(2);
  }
  products[d.tier] = id;
  console.log(`PRODUCT ${d.tier} ${id}`);
  try {
    const pub =
      d.kind === "sub"
        ? await client.subscriptionProducts.publish({ id })
        : await client.onetimeProducts.publish({ id });
    published[d.tier] = pub?.product?.status ?? pub?.status ?? "published";
  } catch (err) {
    published[d.tier] = "publish_failed: " + String(err?.message ?? err).slice(0, 200);
  }
  console.log(`PUBLISH ${d.tier} ${published[d.tier]}`);
}

let couponId = "";
try {
  const coupon = await client.coupons.create({
    storeId: STORE,
    name: `Volume Booster Pro first month $2 (${PROJECT})`,
    // $4.99 -> $2.00 for the first billing period, monthly product only;
    // the Worker applies it server-side to first-time buyers only.
    discount: { type: "fixed_amount", amountOff: { USD: "2.99" } },
    duration: "once",
    productIds: ["PROD_5PT1nJdD0caRQeeQjp52VG"],
  });
  couponId = coupon?.coupon?.id ?? coupon?.id ?? coupon?.code ?? "";
  console.log(`COUPON pro-first-month-2 ${couponId}`);
} catch (err) {
  console.log("COUPON_FAILED " + String(err?.message ?? err).slice(0, 300));
}

console.log(
  "SETUP_PRODUCTS " +
    JSON.stringify({ store: STORE, project: PROJECT, products, coupon: couponId, published })
);
