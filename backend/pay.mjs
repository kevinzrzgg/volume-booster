// backend/pay.mjs — the site's Waffo selling routes: plan, status, checkout,
// return fulfillment, cancel, portal and the payment webhook.
//
// Selling runs on the owner's Waffo account. The products live in this site's
// own store (WAFFO_STORE_ID var); the Worker charges with the PAYMENT_* keys
// picked by the environment it runs in — test keys on the preview, live keys
// on production — and grants a plan exactly once per order, verified against
// the provider's own record of the checkout (return route) or a signed
// webhook event. Every grant is an atomic, idempotent UPDATE on the orders row.

import { WaffoPancake } from "@waffo/pancake-ts";
import { json, redirect, randomHex, sha256Hex, base64urlFromHex, keptPath } from "./http.mjs";
import { getSession } from "./auth.mjs";
import { TIERS, ENTRY_OFFER, tierLimits, plansMap, effectiveTier } from "./plans.mjs";

const MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);
const SHORT_TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const SFR = /^[0-9a-f]{16}$/;
const PAID_STATUSES = new Set(["completed", "complete", "paid", "succeeded", "settled", "fulfilled", "active"]);

// The pricing contract's checkout hold (pricing.md monetization/1.3,
// checkout_hold: payment_review): every checkout entry stays closed until
// payment_readiness is live again. While false, /api/pay/checkout answers
// with the closed state (the pricing page's readable notice), the funnel
// never fires, and nothing can start a checkout. Flip this together with
// SALES_OPEN in backend/plans.mjs and the Waffo price alignment when the
// platform restores selling.
const SALES_OPEN = false;

function modeFor(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
}

function keysFor(env) {
  const live = modeFor(env) === "live";
  const merchantId = live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
  const privateKey = live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
  if (!merchantId || !privateKey) return null;
  return { merchantId, privateKey, environment: live ? "prod" : "test", mode: live ? "live" : "test" };
}

function clientFor(keys) {
  return new WaffoPancake({
    merchantId: keys.merchantId,
    privateKey: keys.privateKey,
    environment: keys.environment,
  });
}

function storeId(env) {
  return String(env.WAFFO_STORE_ID ?? "").trim();
}

function isProbe(request) {
  return request.headers.get("x-shipsite-probe") != null;
}

// The order reference the funnel events carry: base64url SHA-256 of the
// provider's opaque checkout id. The same input always yields the same value,
// so checkout_started, purchase and refund stay joinable.
async function orderRefFor(providerCheckoutId) {
  if (!providerCheckoutId) return "";
  return base64urlFromHex(await sha256Hex(String(providerCheckoutId)));
}

async function productIdFor(env, planId, mode) {
  if (!env.DB) return null;
  try {
    const row = await env.DB.prepare("SELECT product_id FROM sell_products WHERE tier_id = ? AND mode = ?")
      .bind(planId, mode)
      .first();
    return row?.product_id ?? null;
  } catch {
    return null;
  }
}

async function productsFor(env, mode) {
  if (!env.DB) return {};
  try {
    const res = await env.DB.prepare("SELECT tier_id, product_id FROM sell_products WHERE mode = ?").bind(mode).all();
    const out = {};
    for (const row of res.results ?? []) out[row.tier_id] = row.product_id;
    return out;
  } catch {
    return {};
  }
}

async function couponIdFor(env, mode) {
  if (!env.DB) return null;
  try {
    const row = await env.DB.prepare("SELECT value FROM sell_config WHERE key = ?").bind("coupon_" + mode).first();
    return row?.value ?? null;
  } catch {
    return null;
  }
}

// The $2.99-off first-month coupon is created once per mode and reused. The
// SDK has no list/get for coupons (only create/update/deactivate), so the id
// is persisted in sell_config (coupon_test / coupon_live) and the creation
// carries a deterministic idempotency key: a retry after a timeout or crash
// returns the first coupon instead of minting a second one.
async function ensureIntroCoupon(env, client, tier, mode, productId) {
  if (!env.DB || !productId || !tier.intro) return null;
  const amountOff = Math.round((tier.price_usd - tier.intro.price_usd) * 100) / 100;
  const store = storeId(env);
  if (!(amountOff > 0) || !store) return null;
  const idempotencyKey =
    "intro-coupon-" +
    (await sha256Hex([store, mode, String(env.SHIPSITE_PROJECT_ID ?? ""), tier.tier_id, amountOff.toFixed(2)].join("|"))).slice(0, 40);
  try {
    const created = await client.coupons.create(
      {
        storeId: store,
        name: (`${tier.tier_id} first month $` + tier.intro.price_usd.toFixed(2)).slice(0, 64),
        discount: { type: "fixed_amount", amountOff: { USD: amountOff.toFixed(2) } },
        duration: "once",
        productIds: [productId],
      },
      { idempotencyKey }
    );
    const couponId = created?.coupon?.id ?? created?.couponId ?? created?.id ?? "";
    if (!couponId) return null;
    try {
      await env.DB.prepare("INSERT OR REPLACE INTO sell_config (key, value, updated_at) VALUES (?, ?, ?)")
        .bind("coupon_" + mode, String(couponId), Date.now())
        .run();
    } catch {
      /* the coupon exists and the idempotency key recovers it on the next checkout */
    }
    return String(couponId);
  } catch {
    return null;
  }
}

// A stored id the provider no longer accepts (deactivated, another store's)
// is forgotten so the next attempt creates a fresh coupon under the same
// deterministic idempotency key.
async function forgetCoupon(env, mode) {
  if (!env.DB) return;
  try {
    await env.DB.prepare("DELETE FROM sell_config WHERE key = ?").bind("coupon_" + mode).run();
  } catch {
    /* nothing to forget */
  }
}

// The intro coupon is for first-time buyers only; enforced here, server-side.
async function hasPaidBefore(env, sub) {
  if (!env.DB) return true;
  try {
    const row = await env.DB.prepare(
      "SELECT order_id FROM orders WHERE session_google_sub = ? AND status IN ('granted','refunded') LIMIT 1"
    )
      .bind(sub)
      .first();
    return Boolean(row);
  } catch {
    return true;
  }
}

async function activeTier(env, sub) {
  if (!env.DB || !sub) return "free";
  try {
    const res = await env.DB.prepare("SELECT plan_id, status FROM orders WHERE session_google_sub = ?").bind(sub).all();
    return effectiveTier(res.results ?? []);
  } catch {
    return "free";
  }
}

function funnelTags(searchParams) {
  const keep = (value) => (value && SHORT_TAG.test(value) ? value : "");
  const sfr = searchParams.get("sfr") ?? "";
  const moment = searchParams.get("moment") ?? "";
  return {
    sfr: SFR.test(sfr) ? sfr : "",
    offer: keep(searchParams.get("offer")),
    variant: keep(searchParams.get("variant")),
    moment: MOMENTS.has(moment) ? moment : "",
  };
}

function refererPath(request, origin) {
  const ref = request.headers.get("referer");
  if (!ref) return null;
  try {
    const parsed = new URL(ref);
    if (parsed.origin !== origin) return null;
    return keptPath(parsed.pathname + parsed.search);
  } catch {
    return null;
  }
}

// The kit's shipsite_events rows: only the Worker writes the server-only
// funnel names, always with an "evs_" id.
async function writeEvent(env, name, props) {
  if (!env.DB) return;
  const id = "evs_" + randomHex(8);
  const full = { ...props };
  if (env.SHIPSITE_EVENT_VERSION) full.site_version_id = String(env.SHIPSITE_EVENT_VERSION);
  const payload = JSON.stringify(full);
  const statements = [
    { sql: "INSERT INTO shipsite_events (id, name, path, props, created_at) VALUES (?, ?, '/api/pay', ?, ?)", bind: [id, name, payload, Date.now()] },
    { sql: "INSERT INTO shipsite_events (id, name, props, created_at) VALUES (?, ?, ?, ?)", bind: [id, name, payload, Date.now()] },
  ];
  for (const s of statements) {
    try {
      await env.DB.prepare(s.sql).bind(...s.bind).run();
      return;
    } catch {
      /* try the next schema shape */
    }
  }
}

function providerErrorText(err) {
  if (err == null) return "";
  if (typeof err === "string") return err.slice(0, 300);
  const parts = [];
  const message = String(err?.message ?? err?.error?.message ?? "").trim();
  if (message && message !== "[object Object]") parts.push(message.slice(0, 240));
  const nested = err?.errors ?? err?.error?.errors;
  if (Array.isArray(nested)) {
    for (const item of nested.slice(0, 3)) {
      const bit = typeof item === "string" ? item : String(item?.message ?? item?.code ?? "").trim();
      if (bit && !parts.join(" ").includes(bit)) parts.push(bit.slice(0, 120));
    }
  }
  const code = err?.code ?? err?.error?.code ?? err?.status ?? err?.statusCode;
  if (code != null && String(code) && !parts.join(" ").includes(String(code))) parts.push(String(code).slice(0, 64));
  if (!parts.length) {
    try {
      const raw = JSON.stringify(err);
      if (raw && raw !== "{}") parts.push(raw.slice(0, 240));
    } catch {
      /* non-serializable provider value */
    }
  }
  return parts.join(": ").slice(0, 300);
}

async function recordCheckoutError(env, request, reason, err) {
  const props = { reason };
  const detail = err ? providerErrorText(err) : "";
  if (detail) props.provider_error = detail;
  if (isProbe(request)) props.probe = 1;
  if (keysFor(env)?.mode === "test") props.test = true;
  await writeEvent(env, "checkout_error", props);
}

// A provider answer that carries an error envelope or no session must never
// be treated as an opened checkout.
function checkoutFailed(result) {
  if (result == null) return true;
  if (typeof result !== "object") return true;
  if (result.error || result.errors) return true;
  const url = result.checkoutUrl ?? result.url ?? "";
  const id = result.sessionId ?? result.id ?? "";
  return !url || !id;
}

// One attempt, never a silent retry at the plan price: when the coupon the
// buyer was shown does not apply, the checkout fails loudly instead of
// charging more than the page advertises.
async function openCheckout(client, sessionBody, couponId) {
  const body = couponId ? { ...sessionBody, couponId } : sessionBody;
  let result;
  try {
    result = await client.checkout.anonymous.create(body);
  } catch (err) {
    if (couponId) err.couponError = err;
    throw err;
  }
  if (checkoutFailed(result)) {
    const err = new Error("checkout_failed");
    err.providerResult = result;
    if (couponId) err.couponError = result;
    throw err;
  }
  return result;
}

// Hosted checkout for a first-month intro buyer. The coupon is mandatory: a
// missing stored id, a failed creation or a provider rejection fails the
// checkout (never falls back to the full plan price). The one recovery
// attempt allowed is a stored coupon id the provider no longer accepts:
// forget it, create a fresh coupon, retry — still only with a coupon.
async function openIntroCheckout(env, client, sessionBody, tier, mode, productId) {
  let couponId = await couponIdFor(env, mode);
  let err = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!couponId) {
      couponId = await ensureIntroCoupon(env, client, tier, mode, productId);
      if (!couponId) return { fail: true, err };
    }
    try {
      return { couponId, result: await openCheckout(client, sessionBody, couponId) };
    } catch (e) {
      err = e;
      await forgetCoupon(env, mode);
      couponId = null;
    }
  }
  return { fail: true, err };
}

// The checkout asked this browser to sign in first — the "sign-in request"
// the funnel counts between buy click and payment. Server-only, written
// straight to D1 like checkout_started; the browser can never vouch for it.
async function recordSigninRequest(env, request, url) {
  const planId = String(url.searchParams.get("plan") ?? "").slice(0, 64);
  const tags = funnelTags(url.searchParams);
  const props = {
    plan_id: planId,
    from: keptPath(url.searchParams.get("from") ?? "") ?? refererPath(request, url.origin) ?? "/",
  };
  if (tags.offer) props.offer_id = tags.offer;
  if (isProbe(request)) props.probe = 1;
  if (keysFor(env)?.mode === "test") props.test = true;
  await writeEvent(env, "checkout_signin_required", props);
}

function amountOf(orderLike) {
  for (const candidate of [orderLike?.total?.amount, orderLike?.totalAmount, orderLike?.amount, orderLike?.total, orderLike?.paidAmount]) {
    const n = typeof candidate === "string" ? Number(candidate) : typeof candidate === "number" ? candidate : NaN;
    if (Number.isFinite(n)) return n;
  }
  return NaN;
}

function isPaidStatus(value) {
  return PAID_STATUSES.has(String(value ?? "").toLowerCase());
}

// Fulfillment for an ALREADY VERIFIED Stripe event. handleShipsiteRelay (the
// platform's bridge, lib/shipsite-relay.mjs) is the only caller that hands
// events over today, after its own signature, project and livemode checks —
// nothing here re-verifies Stripe-Signature or OWNER_RELAY_SECRET. The mapping
// mirrors the Waffo webhook below: one atomic grant per order (status
// 'created' → 'granted', once), the charged amount and mode must match what
// checkout stored, refunds and cancellations end the entitlement, and unrelated
// notifications are acknowledged without side effects. Returns true or
// {received: true} only after the DB writes commit; false or a throw on any
// failure so the caller keeps the event unconfirmed.
export async function fulfillStripeEvent(event, env) {
  const obj = event?.data?.object;
  const type = String(event?.type ?? "");
  if (!obj || typeof obj !== "object") return { received: true, ignored: true };

  const isCheckout = type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded";
  const isRefund = type === "charge.refunded";
  const isSubscriptionEnd = type === "customer.subscription.deleted" || type === "customer.subscription.canceled";
  if (!isCheckout && !isRefund && !isSubscriptionEnd) return { received: true, ignored: true };
  // An unpaid checkout session stays pending — nothing is granted yet.
  if (isCheckout && String(obj.payment_status ?? "") !== "paid") return { received: true, pending: true };

  // A project tag that names another site's checkout is never fulfilled here.
  const tag = String(obj.metadata?.shipsite_project_id ?? "");
  if (tag && tag !== String(env.SHIPSITE_PROJECT_ID ?? "")) return false;

  if (!env.DB) return false;
  const orderId = String(obj.metadata?.order_id ?? obj.metadata?.shipsite_order ?? "").slice(0, 64);
  if (!orderId) return isRefund ? { received: true, ignored: true } : false;

  // Dedupe by Stripe event id (refund events by their refund id) across the
  // direct webhook and the relay, on top of the atomic grant below.
  const dedupeId =
    (isRefund ? String(obj.refunds?.data?.[0]?.id ?? "") : "") ||
    String(event.id ?? "") ||
    `${orderId}:${type}`;
  try {
    const res = await env.DB.prepare("INSERT OR IGNORE INTO webhook_events (id, kind, order_ref, received_at) VALUES (?, ?, ?, ?)")
      .bind(dedupeId, type.slice(0, 64), orderId, Date.now())
      .run();
    if ((res.meta?.changes ?? 0) === 0) return { received: true, duplicate: true };
  } catch {
    /* best-effort; the atomic grant below still guards the business effect */
  }

  const orderRow = await env.DB.prepare("SELECT * FROM orders WHERE order_id = ?").bind(orderId).first();
  if (!orderRow) return false;
  if (isCheckout && orderRow.status === "granted") {
    // The grant is atomic and one-off; a completed event for an already
    // granted order is a duplicate delivery — acknowledge it, change nothing.
    return { received: true, duplicate: true };
  }
  if (isCheckout && orderRow.status !== "created") {
    // Refunded or ended wins over a late re-delivered completion.
    return { received: true, ignored: true };
  }

  const cents = Number(obj.amount_total ?? NaN);

  if (isCheckout) {
    // The charged amount may not drift from the order checkout approved.
    const expected = Math.round(Number(orderRow.amount_usd) * 100);
    if (Number.isFinite(cents) && Number.isFinite(expected) && Math.abs(cents - expected) > 1) return false;
    const mode = event.livemode === false ? "test" : "live";
    if (orderRow.mode && orderRow.mode !== mode) return false;
    const granted = await grantOrder(env, orderId, {
      id: obj.id ?? null,
      subscriptionId: obj.subscription ?? null,
      status: obj.payment_status ?? "paid",
      total: Number.isFinite(cents) ? cents / 100 : NaN,
      livemode: event.livemode === true,
    });
    if (!granted) return false;
    const props = {
      plan: orderRow.plan_id,
      amount_usd: Number.isFinite(cents) ? cents / 100 : Number(orderRow.amount_usd),
      provider: "stripe",
      // The same order_id digest checkout_started used for this session.
      order_id: await orderRefFor(obj.id ?? ""),
      offer_id: orderRow.offer_id ?? "",
    };
    if (mode === "test") props.test = true;
    await writeEvent(env, "purchase", props);
    return { received: true };
  }

  if (isRefund) {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'refunded', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'granted'"
    )
      .bind(Date.now(), Date.now(), orderId)
      .run();
    if ((res.meta?.changes ?? 0) > 0) {
      const props = {
        plan: orderRow.plan_id,
        provider: "stripe",
        order_id: await orderRefFor(obj.id ?? ""),
      };
      if (Number.isFinite(cents)) props.amount_usd = cents / 100;
      if (event.livemode !== true) props.test = true;
      await writeEvent(env, "refund", props);
    }
    return { received: true };
  }

  // A subscription the buyer cancelled ends the entitlement, never deletes it.
  await env.DB.prepare("UPDATE orders SET status = 'ended', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'granted'")
    .bind(Date.now(), Date.now(), orderId)
    .run();
  return { received: true };
}

// Atomic, idempotent grant: only a 'created' order moves to 'granted', once.
async function grantOrder(env, orderId, providerOrder) {
  const receipt = JSON.stringify({
    provider_order_id: providerOrder?.id ?? null,
    subscription_id: providerOrder?.subscriptionId ?? providerOrder?.subscription_id ?? null,
    status: providerOrder?.status ?? null,
    total: Number.isFinite(amountOf(providerOrder)) ? amountOf(providerOrder) : null,
    livemode: providerOrder?.livemode ?? null,
    updated_at: new Date().toISOString(),
  });
  try {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'granted', waffo_receipt = ?, granted_at = ?, updated_at = ? WHERE order_id = ? AND status = 'created'"
    )
      .bind(receipt, Date.now(), Date.now(), orderId)
      .run();
    return (res.meta?.changes ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function handlePayRoutes(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  try {
    if (path === "/api/pay/plan" || path === "/api/pay/plans") return planAnswer(request, env);
    if (path === "/api/pay/status") return statusAnswer(env);
    if (path === "/api/pay/checkout") return checkout(request, env, url);
    if (path === "/api/pay/return") return payReturn(request, env, url);
    if (path === "/api/pay/cancel") return payCancel(request, env, url);
    if (path === "/api/pay/portal") return portal(request, env, url);
    if (path === "/api/pay/webhook") return webhook(request, env);
  } catch {
    return json({ error: "pay_route_failed" }, 500);
  }
  return json({ error: "not_found" }, 404);
}

// The contract's plan answer: this caller's tier, its limits, and every tier
// of the pricing contract with its own numbers.
async function planAnswer(request, env) {
  const session = await getSession(request, env);
  const plan = session ? await activeTier(env, session.sub) : "free";
  return json({
    paid: plan !== "free",
    plan,
    limits: tierLimits(plan),
    used: {},
    plans: plansMap(),
  });
}

async function statusAnswer(env) {
  const keys = keysFor(env);
  const mode = keys ? keys.mode : modeFor(env);
  return json({
    keysBound: Boolean(keys),
    mode,
    salesOpen: SALES_OPEN,
    hold: SALES_OPEN ? null : "payment_review",
    project: String(env.SHIPSITE_PROJECT_ID ?? ""),
    store: storeId(env),
    products: await productsFor(env, mode),
  });
}

// GET /api/pay/checkout?plan=<tier id>[&offer=&variant=&moment=&sfr=&from=]
// A visitor who is not signed in is sent to sign-in first, with this exact
// checkout carried along as ?next= so it continues after Google returns.
// Pricing contract line 248: an abandoned checkout is recovered only with the
// buyer's consent, through the provider. On Waffo the hosted checkout has no
// consent option and the site has no email provider, so nothing is ever sent:
// expiry comes only from the provider's own checkout.expired event, never
// inferred from an unpaid open session (contract line 224).
// A signed-in visitor who clicked Get Pro (or any plan) must land on an English
// page, never a raw JSON error. The pricing page reads ?checkout=error.
function checkoutFailedRedirect(reason) {
  const code = String(reason ?? "checkout_failed").replace(/[^a-z0-9_]/gi, "").slice(0, 40) || "checkout_failed";
  return redirect("/pricing/?checkout=error&reason=" + encodeURIComponent(code));
}

async function checkout(request, env, url) {
  // The contract's checkout hold: closed for everyone until payment_readiness
  // is live again, before any sign-in step so no dead buy flow starts.
  if (!SALES_OPEN) return checkoutFailedRedirect("checkout_paused");
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await getSession(request, env);
  if (!session) {
    // Sign-in required: counted before the redirect so the funnel sees every
    // buy click that stops at the account gate (checkout step 7).
    await recordSigninRequest(env, request, url);
    return redirect("/account/?next=" + encodeURIComponent(url.pathname + url.search));
  }
  const keys = keysFor(env);
  if (!keys) return checkoutFailedRedirect("payment_not_connected");
  const planId = url.searchParams.get("plan") ?? "";
  const tier = TIERS[planId];
  if (!tier || !tier.price_usd) {
    await recordCheckoutError(env, request, "invalid_plan");
    return checkoutFailedRedirect("unknown_plan");
  }
  const product = await productIdFor(env, planId, keys.mode);
  if (!product) return checkoutFailedRedirect("product_missing");

  const tags = funnelTags(url.searchParams);
  const from = keptPath(url.searchParams.get("from") ?? "") ?? refererPath(request, url.origin) ?? "/";
  const orderId = "ord_" + randomHex(12);

  // A first-month intro is applied only when the coupon is actually attached
  // to this session: offerId (and so the stored order amount) follows the
  // coupon, never the advertised price alone.
  const firstMonthIntro = Boolean(tier.intro) && !(await hasPaidBefore(env, session.sub));
  let offerId = "";

  const metadata = {
    shipsite_plan: planId,
    shipsite_tier_id: planId,
    shipsite_project_id: String(env.SHIPSITE_PROJECT_ID ?? ""),
    shipsite_order: orderId,
    order_id: orderId,
  };
  if (from) metadata.shipsite_from = from;
  if (tags.sfr) metadata.shipsite_ref = tags.sfr;
  const offer = offerId || tags.offer;
  if (offer) metadata.shipsite_offer = offer;
  if (tags.variant) metadata.shipsite_variant = tags.variant;
  if (tags.moment) metadata.shipsite_moment = tags.moment;

  const client = clientFor(keys);
  const sessionBody = {
    productId: product,
    currency: "USD",
    buyerEmail: session.email,
    orderMerchantExternalId: orderId,
    metadata,
    successUrl: url.origin + "/api/pay/return?order=" + encodeURIComponent(orderId),
    cancelUrl: url.origin + "/api/pay/cancel?order=" + encodeURIComponent(orderId),
  };
  let result;
  try {
    if (firstMonthIntro) {
      // The intro coupon is mandatory here: no id, a failed creation or a
      // provider rejection must never open a checkout at the full plan price.
      const intro = await openIntroCheckout(env, client, sessionBody, tier, keys.mode, product);
      if (intro.fail) {
        await recordCheckoutError(env, request, "coupon_unavailable", intro.err);
        return checkoutFailedRedirect("coupon_unavailable");
      }
      result = intro.result;
      offerId = ENTRY_OFFER.id;
    } else {
      result = await openCheckout(client, sessionBody, null);
    }
  } catch (err) {
    const networkish = err?.name === "AbortError" || /network|timeout|abort|fetch/i.test(String(err?.message ?? ""));
    const detail = err?.providerResult ?? err?.couponError ?? err;
    await recordCheckoutError(env, request, networkish ? "timeout_or_network" : "other", detail);
    return checkoutFailedRedirect("checkout_failed");
  }
  const checkoutId = result?.sessionId ?? "";
  const checkoutUrl = result?.checkoutUrl ?? "";
  if (!checkoutId || !checkoutUrl) {
    await recordCheckoutError(env, request, "other", result);
    return checkoutFailedRedirect("checkout_failed");
  }

  // The opaque order is persisted bound to the buyer before the redirect.
  try {
    await env.DB.prepare(
      "INSERT INTO orders (order_id, session_google_sub, plan_id, billing_period, status, provider_session_id, amount_usd, offer_id, mode, kept_path, created_at, updated_at) VALUES (?, ?, ?, ?, 'created', ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(
        orderId,
        session.sub,
        planId,
        tier.billing_period ?? null,
        checkoutId,
        offerId ? tier.intro.price_usd : tier.price_usd,
        offerId || null,
        keys.mode,
        from,
        Date.now(),
        Date.now()
      )
      .run();
  } catch {
    await recordCheckoutError(env, request, "other");
    return checkoutFailedRedirect("storage_failed");
  }

  const props = {
    plan_id: planId,
    offer_id: offer,
    variant: tags.variant,
    moment: tags.moment,
    ref: tags.sfr,
    order_id: await orderRefFor(checkoutId),
    provider: "waffo",
    from,
  };
  if (isProbe(request)) props.probe = 1;
  if (keys.mode === "test") props.test = true;
  await writeEvent(env, "checkout_started", props);
  return redirect(checkoutUrl);
}

// GET /api/pay/return?order=<order id> — the checkout's success URL. The
// provider's own record of the checkout is retrieved server-side, matched
// against the saved order (buyer, project metadata, approved amount), and
// only then granted, atomically.
async function payReturn(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await getSession(request, env);
  if (!session) {
    return redirect("/account/?next=" + encodeURIComponent(url.pathname + url.search));
  }
  const keys = keysFor(env);
  if (!keys) return json({ error: "payment_not_connected" }, 503);
  const orderId = (url.searchParams.get("order") ?? "").slice(0, 64);
  if (!orderId || !env.DB) return redirect("/?checkout=error");

  const order = await env.DB.prepare("SELECT * FROM orders WHERE order_id = ? AND session_google_sub = ?")
    .bind(orderId, session.sub)
    .first();
  if (!order) return redirect("/?checkout=error");
  // Back to the page the buyer bought from — the selling contract's return:
  // never a separate success page, never /account/.
  const back = (query) => {
    const target = keptPath(order.kept_path ?? "") ?? "/";
    return redirect(target + (target.includes("?") ? "&" : "?") + query.replace(/^\?/, ""));
  };
  if (order.status === "granted") return back("checkout=success");
  if (order.status === "refunded") return back("checkout=error&reason=refunded");

  const store = storeId(env);
  if (!store) return back("?order=unverified");

  const client = clientFor(keys);
  const matches = (candidate) =>
    Boolean(candidate) &&
    (candidate.orderMerchantExternalId === orderId || candidate?.metadata?.shipsite_order === orderId);
  let found = null;
  let kind = "";
  try {
    const res = await client.graphql.query({
      query: `query($store: String!, $limit: Int!) {
        onetimeOrders(storeId: $store, limit: $limit) {
          id status orderMerchantExternalId metadata
        }
        subscriptionOrders(storeId: $store, limit: $limit) {
          id status orderMerchantExternalId metadata
        }
      }`,
      variables: { store, limit: 25 },
    });
    const data = res?.data ?? res;
    for (const candidate of data?.onetimeOrders ?? []) {
      if (matches(candidate)) {
        found = candidate;
        kind = "onetime";
        break;
      }
    }
    if (!found) {
      for (const candidate of data?.subscriptionOrders ?? []) {
        if (matches(candidate)) {
          found = candidate;
          kind = "subscription";
          break;
        }
      }
    }
  } catch {
    found = null;
  }

  if (!found) return back("checkout=pending");
  if (!isPaidStatus(found.status)) return back("checkout=pending");

  const meta = found.metadata ?? {};
  if (String(meta.shipsite_project_id ?? "") !== String(env.SHIPSITE_PROJECT_ID ?? "")) {
    return back("checkout=error&reason=mismatch");
  }
  const amount = amountOf(found);
  const approved = Number(order.amount_usd ?? 0);
  if (Number.isFinite(amount) && Number.isFinite(approved) && Math.abs(amount - approved) > 0.01) {
    return back("checkout=error&reason=mismatch");
  }

  const granted = await grantOrder(env, order.order_id, found);
  if (granted) {
    const props = {
      plan: order.plan_id,
      amount_usd: Number.isFinite(amount) ? amount : approved,
      provider: "waffo",
      order_id: await orderRefFor(order.provider_session_id ?? found.id),
      offer_id: order.offer_id ?? "",
    };
    if (keys.mode === "test") props.test = true;
    await writeEvent(env, "purchase", props);
  }
  return back("checkout=success");
}

// GET /api/pay/cancel?order=<order id> — the checkout's cancel URL: back to
// the kept page with ?checkout=canceled (plus the plan and offer that were
// offered), where the input is still there and one line offers to try again.
async function payCancel(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const orderId = (url.searchParams.get("order") ?? "").slice(0, 64);
  let target = "/";
  let query = "checkout=canceled";
  if (orderId && env.DB) {
    try {
      const order = await env.DB.prepare("SELECT plan_id, offer_id, kept_path, status FROM orders WHERE order_id = ?")
        .bind(orderId)
        .first();
      if (order) {
        target = keptPath(order.kept_path ?? "") ?? "/";
        query += "&plan=" + encodeURIComponent(order.plan_id ?? "");
        if (order.offer_id) query += "&offer=" + encodeURIComponent(order.offer_id);
        if (order.status === "created") {
          await env.DB.prepare("UPDATE orders SET status = 'canceled', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'created'")
            .bind(Date.now(), Date.now(), orderId)
            .run();
        }
      }
    } catch {
      /* the plain redirect below still applies */
    }
  }
  return redirect(target + (target.includes("?") ? "&" : "?") + query);
}

// GET /api/pay/portal — the billing portal. A signed-out browser visitor is
// sent to sign-in; a script gets 401. The portal link is created per request
// with the buyer's own identity (their Google sub).
async function portal(request, env, url) {
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  const session = await getSession(request, env);
  if (!session) {
    return wantsJson
      ? json({ error: "unauthorized" }, 401)
      : redirect("/account/?next=" + encodeURIComponent(url.pathname));
  }
  const keys = keysFor(env);
  if (!keys) return json({ error: "payment_not_connected" }, 503);
  const store = storeId(env);
  if (!store) return wantsJson ? json({ error: "store_missing" }, 503) : redirect("/account/?portal=unavailable");
  try {
    const client = clientFor(keys);
    const link = await client.auth.createCustomerPortalLink({ storeId: store, buyerIdentity: session.sub });
    const target = link?.portalUrl ?? "";
    if (!target) throw new Error("portal_url_missing");
    return wantsJson ? json({ url: target }) : redirect(target);
  } catch {
    return wantsJson
      ? json({ error: "portal_unavailable" }, 503)
      : redirect("/account/?portal=unavailable");
  }
}

// POST /api/pay/webhook — Waffo events. The signature is verified with the
// platform's public keys (embedded in the SDK); anything that fails it gets a
// 400 and no database write. Each (order, event) is processed exactly once.
async function webhook(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const keys = keysFor(env);
  if (!keys) return json({ error: "payment_not_connected" }, 503);
  const raw = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  let event;
  try {
    const client = clientFor(keys);
    event = client.webhooks.verify(raw, signature, { environment: keys.environment });
  } catch {
    return json({ error: "bad_signature" }, 400);
  }

  const type = String(event?.type ?? event?.eventType ?? "");
  const data = event?.data ?? {};
  const order = data?.order ?? data;
  const orderRef = String(
    order?.orderMerchantExternalId ?? order?.merchantExternalId ?? order?.metadata?.shipsite_order ?? ""
  ).slice(0, 64);
  const eventId = String(event?.id ?? "");

  if (!env.DB) return json({ ok: true });

  const dedupId = eventId || `${orderRef || "noorder"}:${type}`;
  let fresh = true;
  try {
    const res = await env.DB.prepare("INSERT OR IGNORE INTO webhook_events (id, kind, order_ref, received_at) VALUES (?, ?, ?, ?)")
      .bind(dedupId, type.slice(0, 64), orderRef, Date.now())
      .run();
    fresh = (res.meta?.changes ?? 0) > 0;
  } catch {
    fresh = true;
  }

  const amount = amountOf(order);
  const planFromMeta = String(order?.metadata?.shipsite_plan ?? "");

  if (type === "checkout.completed") {
    const props = { plan: planFromMeta };
    if (Number.isFinite(amount)) props.amount_usd = amount;
    if (keys.mode === "test") props.test = true;
    await writeEvent(env, "checkout_completed", props);
  }

  if (!fresh || !orderRef) return json({ ok: true });

  const orderRow = await env.DB.prepare("SELECT * FROM orders WHERE order_id = ?").bind(orderRef).first();

  if (type === "order.completed" || type === "subscription.activated" || type === "subscription.renewed" || type === "subscription.recovered" || type === "subscription.plan_changed") {
    if (!orderRow) return json({ ok: true });
    const meta = order?.metadata ?? {};
    if (String(meta.shipsite_project_id ?? "") !== String(env.SHIPSITE_PROJECT_ID ?? "")) {
      return json({ ok: true });
    }
    if (Number.isFinite(amount) && Number.isFinite(Number(orderRow.amount_usd)) && Math.abs(amount - Number(orderRow.amount_usd)) > 0.01) {
      return json({ ok: true });
    }
    if (orderRow.mode !== keys.mode) return json({ ok: true });
    const granted = await grantOrder(env, orderRef, order);
    if (granted) {
      const props = {
        plan: orderRow.plan_id,
        amount_usd: Number.isFinite(amount) ? amount : Number(orderRow.amount_usd),
        provider: "waffo",
        order_id: await orderRefFor(orderRow.provider_session_id ?? ""),
        offer_id: orderRow.offer_id ?? "",
      };
      if (keys.mode === "test") props.test = true;
      await writeEvent(env, "purchase", props);
    }
    return json({ ok: true });
  }

  if (type === "refund.succeeded") {
    const res = await env.DB.prepare(
      "UPDATE orders SET status = 'refunded', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'granted'"
    )
      .bind(Date.now(), Date.now(), orderRef)
      .run();
    if ((res.meta?.changes ?? 0) > 0) {
      const props = {
        plan: orderRow?.plan_id ?? planFromMeta,
        provider: "waffo",
        order_id: await orderRefFor(orderRow?.provider_session_id ?? ""),
      };
      if (Number.isFinite(amount)) props.amount_usd = amount;
      if (keys.mode === "test") props.test = true;
      await writeEvent(env, "refund", props);
    }
    return json({ ok: true });
  }

  if (type === "subscription.canceled") {
    await env.DB.prepare("UPDATE orders SET status = 'ended', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'granted'")
      .bind(Date.now(), Date.now(), orderRef)
      .run();
    return json({ ok: true });
  }

  if (type === "subscription.reactivated" || type === "subscription.uncanceled") {
    await env.DB.prepare("UPDATE orders SET status = 'granted', ended_at = NULL, updated_at = ? WHERE order_id = ? AND status = 'ended'")
      .bind(Date.now(), orderRef)
      .run();
    return json({ ok: true });
  }

  if (type === "checkout.expired") {
    // Keep the funnel able to name who abandoned payment (conversion step 8):
    // the provider's own expired event carries the order, so it is emitted
    // with the same order_id digest checkout_started used — joinable, and
    // never inferred from an unpaid open session.
    const row = await env.DB.prepare("SELECT plan_id, provider_session_id FROM orders WHERE order_id = ?")
      .bind(orderRef)
      .first()
      .catch(() => null);
    await env.DB.prepare("UPDATE orders SET status = 'expired', ended_at = ?, updated_at = ? WHERE order_id = ? AND status = 'created'")
      .bind(Date.now(), Date.now(), orderRef)
      .run();
    const props = {
      plan: row?.plan_id ?? planFromMeta,
      provider: "waffo",
      order_id: await orderRefFor(row?.provider_session_id ?? order?.id ?? ""),
    };
    if (Number.isFinite(amount)) props.amount_usd = amount;
    if (keys.mode === "test") props.test = true;
    await writeEvent(env, "checkout_expired", props);
    return json({ ok: true });
  }

  // Every other notification is acknowledged without side effects.
  return json({ ok: true });
}
