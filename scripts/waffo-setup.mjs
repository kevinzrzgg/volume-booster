// One-shot setup for the owner's Waffo store, re-run for the owner's
// 2026-12-24 offer decision: Studio (monthly + yearly) and the one-time
// Credit Pack join the catalog, Pro yearly is repriced $39 -> $49 (a new
// product — a price is never edited), and a new intro coupon carries the
// $2 first month ($2.99 off Pro's first monthly period, replacing the retired
// $3.99-off coupon).
//
//   node scripts/waffo-setup.mjs            create the new products + coupon
//   node scripts/waffo-setup.mjs --retire   retire the old products + coupon
//
// Run the create pass early and the retire pass only once the new site
// version is live: until then the deployed site still sells Pro yearly and
// the Lifetime license through the old product ids. The ids this prints go
// into migrations/0006_new_tiers.sql; the Worker reads them from the
// sell_products / sell_config tables, never from literals.
//
// Needs the payment test keys (or the live PAYMENT_* names) in the
// environment, plus SHIPSITE_PROJECT_ID and WAFFO_STORE_ID.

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
  console.error("missing SHIPSITE_PROJECT_ID, WAFFO_STORE_ID or the payment keys");
  process.exit(1);
}
const retireOnly = process.argv.includes("--retire");

const client = new WaffoPancake({ merchantId, privateKey, environment: "test" });

// Recorded from migrations/0005. Products are store wide: the same id serves
// the test preview and the live production checkout once its production
// version is published.
const REUSE = {
  pro: "PROD_5PT1nJdD0caRQeeQjp52VG", // Pro monthly $4.99 — unchanged, reused
};
const RETIRE = {
  "pro-annual-39": { id: "PROD_36WXn1g8zClrhlYg2mmUKJ", kind: "sub" }, // old Pro yearly $39
  lifetime: { id: "PROD_3gh9Z6uzXR3h9uaaXdZfjj", kind: "onetime" }, // lifetime license, rejected by the owner
};
const OLD_COUPON = "CPN_73iWukzXw089ORFJHln3FK"; // $3.99 off — the retired $1 first month

if (!retireOnly) {
  // The pricing contract's paid tiers, one product each. Product ids are
  // store wide: the same id serves the test preview and the live production
  // checkout once its production version is published.
  const defs = [
    {
      tier: "pro-annual",
      kind: "sub",
      name: `Volume Booster Pro yearly (${PROJECT})`,
      billingPeriod: "yearly",
      price: "49.00",
      description: "Volume Booster Pro plan, billed yearly",
    },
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
      price: "99.00",
      description: "Volume Booster Studio plan, billed yearly",
    },
    {
      tier: "credit-pack",
      kind: "onetime",
      name: `Volume Booster Credit Pack (${PROJECT})`,
      price: "19.95",
      description: "Volume Booster Credit Pack — 100 boosts, one payment",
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

  // The new intro coupon: $4.99 -> $2.00 for the first billing period,
  // monthly product only. The site applies it server-side only when the
  // buyer has never paid before, so a cancelled buyer does not get it twice.
  let couponId = "";
  try {
    const coupon = await client.coupons.create({
      storeId: STORE,
      name: `Volume Booster Pro first month $2 (${PROJECT})`,
      discount: { type: "fixed_amount", amountOff: { USD: "2.99" } },
      duration: "once",
      productIds: [REUSE.pro],
    });
    couponId = coupon?.coupon?.id ?? coupon?.id ?? coupon?.code ?? "";
    console.log(`COUPON pro-first-month-2 ${couponId}`);
  } catch (err) {
    console.log("COUPON_FAILED " + String(err?.message ?? err).slice(0, 300));
  }

  console.log(
    "SETUP_PRODUCTS " +
      JSON.stringify({ store: STORE, project: PROJECT, reuse: REUSE, products, coupon: couponId, published })
  );
}

if (retireOnly) {
  // Retire the old Pro yearly ($39) product and the Lifetime license: the
  // delivered site no longer sells them, and a price is never edited in
  // place. Each retirement is printed so a wrong response can be inspected.
  for (const [label, r] of Object.entries(RETIRE)) {
    try {
      const res =
        r.kind === "sub"
          ? await client.subscriptionProducts.updateStatus({ id: r.id, status: "inactive" })
          : await client.onetimeProducts.updateStatus({ id: r.id, status: "inactive" });
      console.log(`RETIRE ${label} ${JSON.stringify(res).slice(0, 240)}`);
    } catch (err) {
      console.log(`RETIRE_FAILED ${label} ` + String(err?.message ?? err).slice(0, 240));
    }
  }
  try {
    const res = await client.coupons.deactivate({ id: OLD_COUPON });
    console.log("RETIRE coupon " + JSON.stringify(res).slice(0, 240));
  } catch (err) {
    console.log("RETIRE_COUPON_FAILED " + String(err?.message ?? err).slice(0, 240));
  }
}
