// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
import { handleAuthRoutes } from "./backend/auth.mjs";
import { handlePayRoutes, fulfillStripeEvent } from "./backend/pay.mjs";
import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "./lib/shipsite-relay.mjs";
import { checkoutHandoff } from "./lib/shipsite-checkout.mjs";

const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// Canonical-host hygiene (public asset maintenance v1). In production only,
// a static public page reached on an alias host (www. of the canonical host,
// or the apex when the canonical is www.) is moved once, permanently, to the
// host NEXT_PUBLIC_SITE_URL names, so search engines see one URL per page.
// The helper itself refuses every uncertain or conflicting rule: non-GET/HEAD,
// non-https, a canonical that is not a plain https root (ports, paths,
// workers.dev / pages.dev / localhost), API, payment, auth and account-ish
// paths, and any URL carrying an OAuth or checkout parameter — none of those
// ever redirect, and the preview environment never redirects at all.
// Must stay behavior-identical to publicHostRedirect in worker.backend.mjs.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// Public hashed stylesheets survive a deploy that no longer ships them: the
// first good copy is kept in the isolate's cache, and a production 404 for a
// URL that matches one restores it, so a page cached by a visitor or a CDN
// never renders unstyled while its CSS is being re-fetched. Everything else —
// non-production, non-GET, query strings, authorized or ranged requests, any
// non-CSS path — passes through untouched, and cache availability never
// blocks asset delivery. The execution context is awaited by the caller
// before the security headers are applied, so a restored copy carries them.
// Must stay behavior-identical to retainedStyle in worker.backend.mjs.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// Rate limit, per IP, in the isolate's memory: 5 messages per 10 minutes.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const rateBuckets = new Map();

function ipHash(request) {
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  // Salted so the stored value is not the IP itself; the salt is deployment-local.
  let h = 0x811c9dc5;
  const text = `vb-contact-salt:${ip}`;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

function rateLimited(request) {
  const now = Date.now();
  const key = ipHash(request);
  const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  hits.push(now);
  rateBuckets.set(key, hits);
  return hits.length > RATE_LIMIT_MAX;
}

async function handleContact(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  if (!env.DB) {
    return json({ error: "storage_unavailable" }, 503);
  }
  if (rateLimited(request)) {
    return json({ error: "too_many_requests" }, 429);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  const message = String(body.message ?? "").trim();
  // name is optional: the form asks for a reply address and the message; a
  // signed-in visitor may send a name alongside.
  if (name.length > 120) return json({ error: "invalid_name" }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: "invalid_email" }, 400);
  if (!message || message.length > 4000) return json({ error: "invalid_message" }, 400);
  // The owner's Studio inbox reads shipsite_contact_messages: one row per
  // message, id "msg_" + 16 hex, path the page it was sent from, payload a
  // JSON object with the form's fields, created_at an ISO time.
  const id = "msg_" + Array.from({ length: 16 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  const refererPath = (() => {
    try {
      const referer = request.headers.get("referer");
      return referer ? new URL(referer).pathname.slice(0, 200) : null;
    } catch { return null; }
  })();
  const path = typeof body.path === "string" && body.path.length > 0 && body.path.length <= 200
    ? body.path
    : refererPath;
  const payload = JSON.stringify({ name, email, message }).slice(0, 8000);
  await env.DB.prepare(
    "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)"
  ).bind(id, path, payload, new Date().toISOString()).run();
  return json({ ok: true, id }, 201);
}

// POST /api/_site/events — the site's own anonymous event log. Browser-sent
// rows get an "evt_" id; the payment-authoritative names the contract
// reserves are refused with a 400 and stored nothing: a page cannot vouch
// for a payment, so those names never enter the log from a browser.
// "trial_task" is server-only settlement (backend/trial-task.mjs): a browser
// POST can never vouch for a job's entitlement, delivery or cost, so it is
// refused here like the payment names.
const RESERVED_EVENT_NAMES = new Set([
  "purchase",
  "refund",
  "checkout_started",
  "checkout_completed",
  "checkout_expired",
  "checkout_signin_required",
  "trial_task",
]);

async function handleEvents(request, env) {
  if (!env.DB) return json({ error: "no_database" }, 503);
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 60 || RESERVED_EVENT_NAMES.has(name)) return json({ error: "invalid_name" }, 400);
  let props = null;
  if (body.props != null) {
    try {
      props = JSON.stringify(body.props).slice(0, 2000);
    } catch {
      return json({ error: "invalid_props" }, 400);
    }
  }
  const path = typeof body.path === "string" ? body.path.slice(0, 200) : null;
  const id = "evt_" + Array.from({ length: 16 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
  const insert = () =>
    env.DB.prepare("INSERT INTO shipsite_events (id, name, props, path) VALUES (?, ?, ?, ?)")
      .bind(id, name, props, path)
      .run();
  try {
    await insert();
  } catch (err) {
    // A fresh D1 may not have the events table yet (e.g. a smoke environment
    // that has not had migrations applied): create it and retry once rather
    // than answering a visitor's first event with a 500.
    if (!/no such table/i.test(String(err))) throw err;
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, props TEXT, path TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name, created_at)").run();
    await insert();
  }
  return json({ ok: true }, 201);
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function handleFetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    // Platform-owned auth and Stripe relay kit: mounted before every other
    // dispatch. handleShipsiteAuth owns the bridge sign-in routes when the
    // bindings exist and returns null otherwise (the site's own Google
    // handlers below then serve); handleShipsiteRelay verifies signed events
    // at /api/pay/relay and calls fulfillStripeEvent — the same shared
    // fulfillment the direct webhook route uses — only for verified events.
    const authResponse = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID });
    if (authResponse) return authResponse;
    const relayResponse = await handleShipsiteRelay(request, env, { projectId: env.SHIPSITE_PROJECT_ID, fulfill: (event, e) => fulfillStripeEvent(event, e) });
    if (relayResponse) return relayResponse;
    const requestUrl = new URL(request.url);
    if (requestUrl.pathname === "/api/_site/contact") return handleContact(request, env);
    if (requestUrl.pathname === "/api/_site/events") return handleEvents(request, env);
    if (requestUrl.pathname.startsWith("/api/auth/")) return handleAuthRoutes(request, env);
    if (requestUrl.pathname.startsWith("/api/pay/")) return handlePayRoutes(request, env);
    // Static public pages after every custom route: on a host alias of the
    // configured canonical host, move once to the canonical URL. API, auth
    // and payment routes were dispatched above and never reach this; the
    // helper itself also skips the preview and uncertain host rules.
    const hostRedirect = publicHostRedirect(request, env);
    if (hostRedirect) return new Response(null, {
      status: 308,
      headers: {
        Location: hostRedirect,
        "Cache-Control": "public, max-age=3600",
        "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
        "X-Content-Type-Options": "nosniff",
      },
    });

    const assetsResponse = await env.ASSETS.fetch(request);
    // retainedStyle may return the cached copy of a hashed CSS file, so it is
    // awaited before the headers below are applied: the restored copy then
    // carries the same security and cache headers as a fresh asset would.
    const response = await retainedStyle(request, assetsResponse, env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(requestUrl.pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    // A preview (dev and preview Workers alike; production declares itself
    // "production") must tell robots to stay out, whatever the build set.
    if (preview) headers.set("X-Robots-Tag", "noindex, nofollow");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
}

// The selling kit's checkout handoff, wrapped once around the handler: it
// turns the checkout route's redirect into the inline JSON the funnel
// delegate navigates to, and stamps /api/pay/status so the page knows
// hosted-redirect checkout is live. Every other request passes through.
export default { fetch: checkoutHandoff(handleFetch) };
