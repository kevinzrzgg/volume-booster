import { handleAuth } from "./backend/auth.mjs";
import { handlePay } from "./backend/pay.mjs";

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

// Contact rate limit, per IP, in D1 so the counter survives restarts and is
// shared across isolates: 3 messages per hour per IP (backend contract be-6).
const CONTACT_WINDOW_MS = 60 * 60 * 1000;
const CONTACT_MAX = 3;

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

// True when this IP already sent CONTACT_MAX messages this hour. One row per
// key in rate_limits; a window started more than an hour ago opens a new one.
async function contactRateLimited(env, request) {
  const key = "contact:" + ipHash(request);
  const now = Date.now();
  const row = await env.DB.prepare("SELECT window_start, count FROM rate_limits WHERE key = ?").bind(key).first();
  const started = row ? new Date(row.window_start + (row.window_start.endsWith("Z") ? "" : "Z")).getTime() : NaN;
  if (!row || !Number.isFinite(started) || started < now - CONTACT_WINDOW_MS) {
    const iso = new Date().toISOString();
    await env.DB
      .prepare("INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1")
      .bind(key, iso)
      .run();
    return false;
  }
  if (row.count >= CONTACT_MAX) return true;
  await env.DB.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ? AND window_start = ?").bind(key, row.window_start).run();
  return false;
}

async function handleContact(request, env) {
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  if (!env.DB) {
    return json({ error: "storage_unavailable" }, 503);
  }
  if (await contactRateLimited(env, request)) {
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
  if (!name || name.length > 120) return json({ error: "invalid_name" }, 400);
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
// for a payment, so those four names never enter the log from a browser.
const RESERVED_EVENT_NAMES = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);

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

// Security headers shared by every answer the Worker writes itself — pages,
// assets and the API's JSON and redirects alike (transport contract: HSTS,
// nosniff, CSP with frame rules, referrer and permissions policy; a preview
// keeps no X-Frame-Options so the Studio preview frame still works).
function applySecurityHeaders(headers, requestUrl, env) {
  const preview = env.SHIPSITE_ENVIRONMENT === "preview";
  headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com`);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
  headers.set("X-Content-Type-Options", "nosniff");
  if (!preview) headers.set("X-Frame-Options", "DENY");
  else headers.delete("X-Frame-Options");
  headers.set("Referrer-Policy", referrerPolicyFor(requestUrl.href));
  headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
}

// The Worker's own API surface: contact, events, sign-in and payments. Every
// answer gets the security headers; a preview marks each one noindex, since
// the transport contract counts redirects as pages.
async function handleApi(request, env, path) {
  if (request.method === "GET" || request.method === "HEAD") {
    if (path === "/api/_site/contact" || path === "/api/_site/events" || path === "/api/pay/webhook") {
      // Write-only endpoints answer a browser visit with a page, not raw JSON.
      return new Response(null, { status: 303, headers: { Location: "/" } });
    }
  }
  if (path === "/api/_site/contact") return handleContact(request, env);
  if (path === "/api/_site/events") return handleEvents(request, env);
  const authResponse = await handleAuth(request, env, path);
  if (authResponse) return authResponse;
  if (path.startsWith("/api/pay/")) return handlePay(request, env, path);
  return null;
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export default {
  async fetch(request, env) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const requestUrl = new URL(request.url);
    const path = requestUrl.pathname;
    if (path === "/api/_site/contact" || path === "/api/_site/events" || path.startsWith("/api/auth") || path.startsWith("/api/pay")) {
      const apiResponse = (await handleApi(request, env, path)) ?? new Response(null, { status: 404 });
      const headers = new Headers(apiResponse.headers);
      applySecurityHeaders(headers, requestUrl, env);
      // The transport contract counts a preview's redirects as pages: every
      // API answer on a preview carries noindex alongside the pages' own meta.
      if (env.SHIPSITE_ENVIRONMENT === "preview") headers.set("X-Robots-Tag", "noindex, nofollow");
      headers.set("Cache-Control", "no-store");
      return new Response(apiResponse.body, { status: apiResponse.status, statusText: apiResponse.statusText, headers });
    }
    const response = await env.ASSETS.fetch(request);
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
    applySecurityHeaders(headers, requestUrl, env);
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
  },
};
