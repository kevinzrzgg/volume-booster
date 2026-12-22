// /api/pay/* — this site sells in its own Worker, on the owner's Waffo store.
// The preview charges with the test keys, production with the live keys; the
// environment the Worker runs in (SHIPSITE_ENVIRONMENT) chooses, never
// "whichever key happens to be present".
// Entry offer (pricing contract): Pro, first month $1 then $2.99/mo — new
// buyers only. Enforced twice: the Waffo coupon's per-buyer limit, and this
// Worker, which attaches the coupon only when this buyer has never paid.
import { currentUser, sign_in_ready } from "./auth.mjs";
import {
  payMode,
  paymentReady,
  TIERS,
  tierLimits,
  productIdFor,
  activeTier,
  createCheckoutSession,
  createPortalLink,
  verifyDelivery,
  retrievePaymentByRef,
  amountMatches,
  grantPayment,
  refreshPlan,
  recordServerEvent,
} from "./waffo.mjs";

const ENTRY_TIER = "pro";
const ENTRY_OFFER_ID = "pro-first-month-1";
const SIGNATURE_HEADERS = ["waffo-signature", "x-waffo-signature", "webhook-signature", "x-webhook-signature"];
const PERIOD_MS = { month: 30 * 864e5, year: 365 * 864e5 };
const SETTLED_STATUSES = ["paid", "completed", "settled", "succeeded", "captured", "active"];

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}
function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location } });
}
function wantsHtml(request) {
  return (request.headers.get("accept") ?? "").includes("text/html");
}
// A return path may only ever be a path on this site.
function safeFromPath(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw.slice(0, 300);
}
function fromPathOf(request, url) {
  const from = url.searchParams.get("from");
  if (from) return safeFromPath(from);
  try {
    const referer = request.headers.get("referer");
    if (referer) {
      const r = new URL(referer);
      if (r.origin === url.origin) return safeFromPath(r.pathname + r.search);
    }
  } catch {}
  return "/";
}
function withState(path, state) {
  return path + (path.includes("?") ? "&" : "?") + "checkout=" + state;
}
function orderRef() {
  return "ref_" + crypto.randomUUID().replace(/-/g, "");
}
// The opaque order id shared by the provider checkout and our events:
// a SHA-256 digest of our own ref, so it exists before the provider call.
async function opaqueOrderId(ref) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(ref)));
  return Array.from(new Uint8Array(raw))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}
async function paidBefore(env, userId) {
  const row = await env.DB.prepare("SELECT 1 AS x FROM orders WHERE user_id = ? AND status = 'paid' LIMIT 1").bind(userId).first();
  return !!row;
}
function introCouponId(env) {
  const id = env.WAFFO_COUPON_PRO_INTRO;
  return typeof id === "string" && id.length > 0 ? id : null;
}
// Browsers following a payment link always get a page of ours, never raw JSON.
function unavailablePage(origin) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Checkout isn't connected yet — Volume Booster</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#e7e2f7;background:#14121c;margin:0;display:grid;place-items:center;min-height:100vh}main{max-width:30rem;padding:2.5rem}h1{font-size:1.35rem;margin:0 0 .75rem}p{color:#a49fc0;margin:.5rem 0}a{color:#a78bfa}</style></head><body><main><h1>Checkout isn&#8217;t connected yet</h1><p>Payment setup is still in progress, so plans can&#8217;t be bought right now. The booster itself stays free and needs no account.</p><p><a href="/">Back to Volume Booster</a></p></main></body></html>`;
}
function isSettled(p) {
  const flat = SETTLED_STATUSES.includes(String(p?.status ?? "").toLowerCase());
  const one = SETTLED_STATUSES.includes(String(p?.onetimeOrder?.status ?? "").toLowerCase());
  const sub = SETTLED_STATUSES.includes(String(p?.subscriptionOrder?.status ?? "").toLowerCase());
  return flat || one || sub;
}
// The single idempotent grant both the return route and the webhook go
// through. grantPayment's pending->paid flip makes double delivery a no-op.
async function settle(env, { ref, providerOrderId, currentPeriodEnd }) {
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(ref).first();
  if (!order || order.provider !== "waffo") return { seen: false };
  if (order.project !== String(env.SHIPSITE_PROJECT_ID ?? "")) return { seen: true, rejected: "project_mismatch" };
  const period = TIERS[order.tier]?.period ?? "";
  let renewsAt = null;
  if (typeof currentPeriodEnd === "string" && Number.isFinite(Date.parse(currentPeriodEnd))) {
    renewsAt = new Date(Date.parse(currentPeriodEnd)).toISOString();
  } else if (period === "month") {
    renewsAt = new Date(Date.now() + PERIOD_MS.month).toISOString();
  } else if (period === "year") {
    renewsAt = new Date(Date.now() + PERIOD_MS.year).toISOString();
  }
  const granted = await grantPayment(env, {
    ref,
    userId: order.user_id,
    providerOrderId: providerOrderId ?? null,
    tier: order.tier,
    period,
    renewsAt,
  });
  if (granted) {
    const order_id = await opaqueOrderId(ref);
    await recordServerEvent(env, "purchase", {
      tier: order.tier,
      amount_usd: order.amount_usd,
      currency: order.currency,
      provider: "waffo",
      order_id,
      ref,
      mode: payMode(env),
    });
    await recordServerEvent(env, "checkout_completed", { plan_id: order.tier, ref, order_id, provider: "waffo" });
  }
  return { seen: true, granted, order };
}

export async function handlePay(request, env, path) {
  if (!path.startsWith("/api/pay/")) return null;
  const url = new URL(request.url);
  const route = path.replace(/\/+$/, "") || "/api/pay";
  const mode = payMode(env);
  const html = wantsHtml(request);

  // --- GET /api/pay/status — what is bound, and what checkout charges with.
  if (route === "/api/pay/status" && request.method === "GET") {
    return json({
      keysBound: paymentReady(env),
      mode,
      project: String(env.SHIPSITE_PROJECT_ID ?? ""),
      ready: paymentReady(env) && !!env.DB,
      products: {
        pro: productIdFor(env, "pro"),
        "pro-annual": productIdFor(env, "pro-annual"),
        lifetime: productIdFor(env, "lifetime"),
      },
    });
  }

  // --- GET /api/pay/plan — the caller's plan, and every tier's contract
  // numbers (QA reads this: each paid tier's allowances, unlike Free's).
  if (route === "/api/pay/plan" && request.method === "GET") {
    const sessionId = url.searchParams.get("session_id");
    if (sessionId) {
      const order = await env.DB.prepare("SELECT tier, status FROM orders WHERE id = ?").bind(sessionId).first();
      if (!order) return json({ error: "unknown_session" }, 404);
      const plan = order.status === "paid" ? order.tier : "free";
      return json({ status: order.status, plan, paid: order.status === "paid" });
    }
    const user = await currentUser(env, request);
    let tier = "free";
    if (user) {
      await refreshPlan(env, user); // bounded: only lifts an ending subscription
      tier = await activeTier(env, user.user_id);
    }
    const coupon = introCouponId(env);
    const plans = {};
    for (const [id, t] of Object.entries(TIERS)) {
      plans[id] = {
        label: t.label,
        price: t.price,
        period: t.period,
        ...(t.intro_price ? { intro_price: t.intro_price } : {}),
        limits: t.limits,
        ...(t.productVar ? { product_id: productIdFor(env, id) } : {}),
      };
    }
    return json({
      paid: tier !== "free",
      plan: tier,
      limits: tierLimits(tier),
      used: null,
      plans,
      offers: coupon
        ? [{ plan: ENTRY_TIER, offer_id: ENTRY_OFFER_ID, intro_price_usd: TIERS[ENTRY_TIER].intro_price, price_usd: TIERS[ENTRY_TIER].price, period: TIERS[ENTRY_TIER].period, first_period_only: true, active: true, ends_at: null }]
        : [],
    });
  }

  // --- /api/pay/checkout — the link every buy button is. Browsers leave for
  // the provider's hosted page at once; scripts get the URL as JSON.
  if (route === "/api/pay/checkout" && (request.method === "GET" || request.method === "POST")) {
    const tier = (url.searchParams.get("plan") ?? "").trim();
    if (!TIERS[tier] || tier === "free") {
      await recordServerEvent(env, "checkout_error", { reason: "invalid_plan", plan_id: tier || null });
      return html ? redirect(withState(fromPathOf(request, url), "error")) : json({ error: "invalid_plan" }, 400);
    }
    if (!paymentReady(env) || !env.DB) {
      return html
        ? new Response(unavailablePage(url.origin), { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })
        : json({ error: "payment_not_connected" }, 503);
    }
    const user = await currentUser(env, request);
    if (!user) {
      if (!sign_in_ready(env)) {
        return html
          ? new Response(unavailablePage(url.origin), { status: 503, headers: { "content-type": "text/html; charset=utf-8" } })
          : json({ error: "google_auth_not_configured" }, 401);
      }
      // A signed-out buyer signs in first, then lands back on this checkout.
      return redirect(`/api/auth/google/start?return=${encodeURIComponent(url.pathname + url.search)}`, 302);
    }
    const coupon = tier === ENTRY_TIER && introCouponId(env) && !(await paidBefore(env, user.user_id)) ? introCouponId(env) : null;
    const amount = coupon ? (TIERS[tier].intro_price ?? TIERS[tier].price) : TIERS[tier].price;
    const ref = orderRef();
    const fromPath = fromPathOf(request, url);
    let session = null;
    let failure = null;
    try {
      session = await createCheckoutSession(env, { tier, buyerEmail: user.email, ref, origin: url.origin, couponId: coupon, orderId: await opaqueOrderId(ref) });
    } catch (error) {
      failure = String(error?.message ?? error);
    }
    const sessionUrl = session?.url ?? session?.checkoutUrl ?? null;
    if (!sessionUrl) {
      await recordServerEvent(env, "checkout_error", { reason: failure ? "timeout_or_network" : "other", plan_id: tier, ref, detail: (failure ?? "no_url").slice(0, 200) });
      return html ? redirect(withState(fromPath, "error")) : json({ error: "checkout_unavailable" }, 502);
    }
    await env.DB
      .prepare(
        "INSERT INTO orders (id, user_id, tier, period, amount_usd, currency, provider, store_id, project, from_path, coupon_applied, mode) VALUES (?, ?, ?, ?, ?, ?, 'waffo', ?, ?, ?, ?, ?)"
      )
      .bind(ref, user.user_id, tier, TIERS[tier].period ?? "", amount, "USD", String(env.WAFFO_STORE_ID ?? ""), String(env.SHIPSITE_PROJECT_ID ?? ""), fromPath, coupon ? 1 : 0, mode)
      .run();
    await recordServerEvent(env, "checkout_started", {
      plan_id: tier,
      offer_id: coupon ? ENTRY_OFFER_ID : null,
      ref,
      order_id: await opaqueOrderId(ref),
      provider: "waffo",
      from: fromPath,
      mode,
    });
    return html ? redirect(sessionUrl) : json({ url: sessionUrl, ref });
  }

  // --- GET /api/pay/return — the buyer is back from the hosted page. The
  // payment is retrieved server-side with our own credentials and matched
  // against the pending order before anything is granted.
  if (route === "/api/pay/return" && request.method === "GET") {
    const ref = url.searchParams.get("ref") ?? "";
    const order = ref ? await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(ref).first() : null;
    if (!order) return redirect(withState("/", "unknown"), 303);
    if (order.status === "paid") return redirect(withState(safeFromPath(order.from_path), "settled"), 303);
    if (!paymentReady(env)) return redirect(withState(safeFromPath(order.from_path), "pending"), 303);
    let payments = null;
    try {
      payments = await retrievePaymentByRef(env, ref);
    } catch (error) {
      await recordServerEvent(env, "checkout_error", { reason: "timeout_or_network", plan_id: order.tier, ref, detail: String(error?.message ?? error).slice(0, 200) });
    }
    const hit = (payments ?? []).find((p) => isSettled(p) && amountMatches(p, order.amount_usd));
    if (hit) {
      await settle(env, { ref, providerOrderId: hit.orderId ?? hit.order_id ?? null });
      return redirect(withState(safeFromPath(order.from_path), "settled"), 303);
    }
    return redirect(withState(safeFromPath(order.from_path), "pending"), 303);
  }

  // --- POST /api/pay/webhook — verified deliveries only; unknown events are
  // acknowledged without side effects; grants are idempotent.
  if (route === "/api/pay/webhook" && request.method === "POST") {
    const raw = await request.text();
    const signature = SIGNATURE_HEADERS.map((h) => request.headers.get(h)).find(Boolean) ?? undefined;
    let event;
    try {
      event = verifyDelivery(env, raw, signature);
    } catch (error) {
      return json({ error: "bad_signature", detail: String(error?.message ?? error).slice(0, 120) }, 400);
    }
    const type = String(event?.type ?? "");
    const data = event?.data ?? {};
    const ref = data.orderMerchantExternalId ?? data.orderMetadata?.ref ?? null;
    if (!ref) return json({ received: true });
    const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(String(ref)).first();
    if (!order || order.provider !== "waffo") return json({ received: true });
    if (order.project !== String(env.SHIPSITE_PROJECT_ID ?? "")) return json({ received: true, rejected: "project_mismatch" });

    if (type === "order.completed") {
      if (String(data.orderStatus ?? "completed").toLowerCase() === "refunded") return json({ received: true });
      const charged = Number(data.chargedAmount ?? NaN);
      if (Number.isFinite(charged) && Math.abs(charged - order.amount_usd) > 0.011) {
        await recordServerEvent(env, "checkout_error", { reason: "amount_mismatch", plan_id: order.tier, ref, expected: order.amount_usd, charged });
        return json({ received: true, rejected: "amount_mismatch" }, 200);
      }
      await settle(env, { ref, providerOrderId: data.orderId ?? null });
      return json({ received: true });
    }
    if (type === "subscription.activated" || type === "subscription.payment_succeeded") {
      if (order.status === "paid" && type === "subscription.payment_succeeded") {
        // A renewal charge: extend the stored period, once per delivery.
        const plan = await env.DB.prepare("SELECT renews_at FROM plans WHERE user_id = ?").bind(order.user_id).first();
        const period = TIERS[order.tier]?.period ?? "month";
        const next = new Date(Date.now() + (PERIOD_MS[period] ?? PERIOD_MS.month)).toISOString();
        const current = plan?.renews_at && Number.isFinite(Date.parse(plan.renews_at)) ? Date.parse(plan.renews_at) : 0;
        if (Date.parse(next) > current) {
          await env.DB.prepare("UPDATE plans SET renews_at = ?, updated_at = ? WHERE user_id = ?").bind(next, new Date().toISOString(), order.user_id).run();
          await recordServerEvent(env, "purchase", {
            tier: order.tier,
            amount_usd: Number(data.chargedAmount ?? order.amount_usd) || order.amount_usd,
            currency: order.currency,
            provider: "waffo",
            order_id: await opaqueOrderId(ref),
            ref,
            renewal: true,
            mode,
          });
        }
        return json({ received: true });
      }
      await settle(env, { ref, providerOrderId: data.orderId ?? null, currentPeriodEnd: data.currentPeriodEnd ?? null });
      return json({ received: true });
    }
    if (type === "refund.succeeded") {
      const updated = await env.DB
        .prepare("UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'")
        .bind(String(ref))
        .run();
      if (updated?.meta?.changes) {
        const stillPaid = await env.DB
          .prepare("SELECT 1 AS x FROM orders WHERE user_id = ? AND status = 'paid' AND tier != ? LIMIT 1")
          .bind(order.user_id, order.tier)
          .first();
        if (!stillPaid) await env.DB.prepare("DELETE FROM plans WHERE user_id = ?").bind(order.user_id).run();
        await recordServerEvent(env, "refund", {
          tier: order.tier,
          amount_usd: Number(data.refundedAmount ?? order.amount_usd) || order.amount_usd,
          provider: "waffo",
          order_id: await opaqueOrderId(ref),
          ref,
          mode,
        });
      }
      return json({ received: true });
    }
    return json({ received: true });
  }

  // --- GET /api/pay/portal — the buyer's self-service billing portal.
  if (route === "/api/pay/portal" && request.method === "GET") {
    const user = await currentUser(env, request);
    if (!user) return html ? redirect("/", 303) : json({ error: "sign_in_required" }, 401);
    const tier = await activeTier(env, user.user_id);
    if (tier === "free") return json({ error: "no_paid_plan" }, 404);
    if (!paymentReady(env)) return json({ error: "payment_not_connected" }, 503);
    let link = null;
    try {
      link = await createPortalLink(env, user.email);
    } catch (error) {
      return json({ error: "portal_unavailable", detail: String(error?.message ?? error).slice(0, 200) }, 502);
    }
    const portalUrl = link?.url ?? link?.portalUrl ?? null;
    if (!portalUrl) return json({ error: "portal_unavailable" }, 502);
    return html ? redirect(portalUrl, 302) : json({ url: portalUrl });
  }

  return json({ error: "not_found" }, 404);
}
