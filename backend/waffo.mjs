// Waffo (Pancake) helpers for the site's Worker. The preview charges with the
// owner's test keys, the production Worker with the live keys — chosen by the
// environment the Worker runs in, never by which keys it happens to find.
// Webhook deliveries are verified with @waffo/pancake-ts's built-in public
// keys, so signature checks work even before any Waffo credential is stored.
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";

export function payMode(env) {
  return env.SHIPSITE_ENVIRONMENT === "preview" ? "test" : "live";
}

function payCredentials(env) {
  if (payMode(env) === "test") {
    if (env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY) {
      return { merchantId: env.PAYMENT_TEST_MERCHANT_ID, privateKey: env.PAYMENT_TEST_PRIVATE_KEY };
    }
    return null;
  }
  if (env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY) {
    return { merchantId: env.PAYMENT_MERCHANT_ID, privateKey: env.PAYMENT_PRIVATE_KEY };
  }
  return null;
}

export function paymentReady(env) {
  return payCredentials(env) !== null;
}

function payClient(env) {
  const creds = payCredentials(env);
  return creds ? new WaffoPancake(creds) : null;
}

// Tier ids and limits exactly as the pricing contract states them. The
// product ids live in wrangler vars per environment (test products on the
// preview, live products on production), tagged shipsite_project_id /
// shipsite_tier_id on the provider.
export const TIERS = {
  free: {
    label: "Free",
    price: 0,
    period: "none",
    limits: { max_gain_percent: 600, max_file_mb: 100, max_files_per_job: 1, export_formats: ["wav"] },
  },
  pro: {
    label: "Pro monthly",
    price: 2.99,
    period: "month",
    intro_price: 1,
    productVar: "WAFFO_PRODUCT_PRO",
    limits: { max_gain_percent: 800, max_file_mb: 500, max_files_per_job: 10, export_formats: ["wav", "mp3", "flac"], saved_presets: 20 },
  },
  "pro-annual": {
    label: "Pro yearly",
    price: 24,
    period: "year",
    productVar: "WAFFO_PRODUCT_PRO_ANNUAL",
    limits: { max_gain_percent: 800, max_file_mb: 500, max_files_per_job: 10, export_formats: ["wav", "mp3", "flac"], saved_presets: 20 },
  },
  lifetime: {
    label: "Lifetime",
    price: 19,
    period: "none",
    productVar: "WAFFO_PRODUCT_LIFETIME",
    limits: { max_gain_percent: 800, max_file_mb: 500, max_files_per_job: 10, export_formats: ["wav", "mp3", "flac"], saved_presets: 20 },
  },
};

export const PAID_TIERS = ["pro", "pro-annual", "lifetime"];

export function tierLimits(tier) {
  return (TIERS[tier] ?? TIERS.free).limits;
}

export function productIdFor(env, tier) {
  const t = TIERS[tier];
  if (!t?.productVar) return null;
  const id = env[t.productVar];
  return typeof id === "string" && /^(PROD_|PRD_)/.test(id) ? id : null;
}

// The buyer's plan row, read from D1. Expired subscriptions read as free;
// refreshPlan() below lifts the row back when the provider still has the
// subscription active (a renewal payment whose webhook we missed).
export async function activeTier(env, userId) {
  const plan = await env.DB.prepare("SELECT tier, renews_at FROM plans WHERE user_id = ?").bind(userId).first();
  if (!plan) return "free";
  if (plan.renews_at && new Date(plan.renews_at + (plan.renews_at.endsWith("Z") ? "" : "Z")).getTime() < Date.now()) return "free";
  return plan.tier;
}

// Creates the provider-hosted checkout for one tier. The first-month intro
// (Pro $1 instead of $2.99) is the store coupon applied only when the buyer
// has never paid before — the caller decides that and passes couponId.
export async function createCheckoutSession(env, { tier, buyerEmail, ref, origin, couponId, orderId }) {
  const client = payClient(env);
  const productId = productIdFor(env, tier);
  if (!client || !productId) return null;
  return client.checkout.createSession({
    productId,
    currency: "USD",
    buyerEmail,
    lockBuyerEmail: true,
    successUrl: `${origin}/api/pay/return?ref=${encodeURIComponent(ref)}`,
    expiresInSeconds: 7200,
    metadata: {
      project: String(env.SHIPSITE_PROJECT_ID ?? ""),
      tier,
      ref,
      ...(orderId ? { order_id: String(orderId) } : {}),
    },
    orderMerchantExternalId: ref,
    ...(couponId ? { couponId } : {}),
  });
}

// The buyer's self-service portal (cancel, invoices) — Waffo builds the link
// from the buyer's stable identity, here their account email.
export async function createPortalLink(env, buyerIdentity) {
  const client = payClient(env);
  if (!client) return null;
  return client.auth.createCustomerPortalLink({ storeId: env.WAFFO_STORE_ID, buyerIdentity });
}

// Verify a webhook delivery before anything is written. Throws on any
// signature problem; the caller answers 400.
export function verifyDelivery(env, rawBody, signatureHeader) {
  return verifyWebhook(rawBody, signatureHeader, {
    environment: payMode(env) === "test" ? "test" : "prod",
  });
}

// Server-side retrieval of the payment this Worker's checkout produced (the
// return route's fulfillment path, so test purchases settle without needing
// a preview webhook). Scoped to our own merchant, and orderMerchantExternalId
// is the ref only this Worker ever set, so a hit is our checkout.
export async function retrievePaymentByRef(env, ref) {
  const client = payClient(env);
  if (!client) return null;
  const answer = await client.graphql.query({
    query: `query ($ref: String!) {
      payments(filter: { orderMerchantExternalId: { eq: $ref } }) {
        id
        orderId
        status
        orderMerchantExternalId
        snapshotAmountDetails { currency subtotal taxAmount total taxCategory phase }
        onetimeOrder { id status }
        subscriptionOrder { id status currentPeriodEnd }
      }
    }`,
    variables: { ref },
  });
  const list = answer?.data?.payments;
  return Array.isArray(list) ? list : null;
}

// The settled amount must be the price this Worker approved for the order
// (pre-tax subtotal; the buyer's tax is added on top by the provider).
export function amountMatches(data, expectedUsd) {
  const epsilon = 0.011;
  const candidates = [];
  const details = data?.snapshotAmountDetails;
  if (Array.isArray(details)) {
    for (const d of details) {
      const subtotal = Number(d?.subtotal ?? NaN);
      if (Number.isFinite(subtotal)) candidates.push({ currency: String(d?.currency ?? ""), amount: subtotal });
    }
  }
  if (candidates.length === 0) {
    const breakdown = data?.amountBreakdown;
    if (breakdown && typeof breakdown === "object" && !Array.isArray(breakdown)) {
      const subtotal = Number(breakdown.subtotal ?? breakdown.total ?? NaN);
      if (Number.isFinite(subtotal)) candidates.push({ currency: String(data?.currency ?? ""), amount: subtotal });
    } else {
      const amount = Number(data?.amount ?? NaN);
      if (Number.isFinite(amount)) candidates.push({ currency: String(data?.currency ?? ""), amount });
    }
  }
  return candidates.some((c) => c.currency.toUpperCase() === "USD" && Math.abs(c.amount - expectedUsd) <= epsilon);
}

// Grant the paid tier exactly once, keyed by store + mode + provider order:
// only the first caller that flips this order pending->paid touches plans,
// so a webhook retry and the return route cannot double-apply.
export async function grantPayment(env, { ref, userId, providerOrderId, tier, period, renewsAt }) {
  const now = new Date().toISOString();
  const claim = await env.DB
    .prepare(
      "UPDATE orders SET status = 'paid', provider_ref = ?, paid_at = ? WHERE id = ? AND user_id = ? AND provider = 'waffo' AND mode = ? AND status = 'pending'"
    )
    .bind(providerOrderId ?? "", now, ref, userId, payMode(env))
    .run();
  if (!claim?.meta?.changes) return false;
  await env.DB
    .prepare(
      "INSERT INTO plans (user_id, tier, period, renews_at, source, updated_at) VALUES (?, ?, ?, ?, 'checkout', ?) ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, period = excluded.period, renews_at = excluded.renews_at, source = excluded.source, updated_at = excluded.updated_at"
    )
    .bind(userId, tier, period, renewsAt ?? null, now)
    .run();
  return true;
}

// Bounded authenticated plan refresh: when a subscription's stored period is
// ending (or ended), ask the provider once for the real currentPeriodEnd and
// lift the stored row. Lifetime rows (no renews_at) return untouched.
export async function refreshPlan(env, user) {
  if (!env.DB || !paymentReady(env)) return null;
  const plan = await env.DB
    .prepare("SELECT tier, period, renews_at, source, updated_at FROM plans WHERE user_id = ?")
    .bind(user.user_id)
    .first();
  if (!plan || plan.source !== "checkout" || !plan.renews_at) return plan;
  const due = new Date(plan.renews_at + (plan.renews_at.endsWith("Z") ? "" : "Z")).getTime();
  if (!Number.isFinite(due) || due > Date.now() + 36 * 60 * 60 * 1000) return plan;
  const order = await env.DB
    .prepare(
      "SELECT provider_ref FROM orders WHERE user_id = ? AND tier = ? AND status = 'paid' AND provider_ref IS NOT NULL ORDER BY paid_at DESC LIMIT 1"
    )
    .bind(user.user_id, plan.tier)
    .first();
  if (!order?.provider_ref || !String(order.provider_ref).startsWith("ORD_")) return plan;
  const client = payClient(env);
  if (!client) return plan;
  const answer = await client.graphql.query({
    query: `query ($id: String!) { subscriptionOrder(id: $id) { id status currentPeriodEnd } }`,
    variables: { id: order.provider_ref },
  });
  const sub = answer?.data?.subscriptionOrder;
  if (
    sub?.id === order.provider_ref &&
    ["active", "canceling", "past_due"].includes(sub.status) &&
    Number.isFinite(Date.parse(sub.currentPeriodEnd))
  ) {
    const end = new Date(Date.parse(sub.currentPeriodEnd)).toISOString();
    if (end > plan.renews_at) {
      await env.DB.prepare("UPDATE plans SET renews_at = ?, updated_at = ? WHERE user_id = ?").bind(
        end,
        new Date().toISOString(),
        user.user_id
      ).run();
      plan.renews_at = end;
    }
  }
  return plan;
}

// Server-side analytics rows (checkout_started, purchase, refund). These
// never go through the browser endpoint, which refuses reserved names.
export async function recordServerEvent(env, name, props) {
  if (!env.DB) return;
  try {
    const id = "evt_" + Array.from({ length: 16 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    const enriched = { ...props };
    if (env.SHIPSITE_EVENT_VERSION) enriched.site_version_id = env.SHIPSITE_EVENT_VERSION;
    await env.DB
      .prepare("INSERT INTO shipsite_events (id, name, props, path) VALUES (?, ?, ?, ?)")
      .bind(id, name, JSON.stringify(enriched).slice(0, 2000), null)
      .run();
  } catch (error) {
    console.warn(`event-write-failed:${name}:${error?.message ?? error}`);
  }
}
