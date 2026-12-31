// backend/auth.mjs — the site's own Google sign-in (OAuth 2.0 code flow) and
// its session store. Sessions are opaque tokens in the shipsite_session
// cookie; only the token's SHA-256 hex is kept in D1 (shipsite_sessions), the
// row shape QA's tester also writes by hand. No password, no profile scope
// beyond openid email profile; the account holds only what the plan needs.

import { json, redirect, cookieMap, clearCookie, sha256Hex, randomHex } from "./http.mjs";
import { effectiveTier, tierLimits } from "./plans.mjs";

const SESSION_COOKIE = "shipsite_session";
const SESSION_HINT_COOKIE = "shipsite_session_hint";
const OAUTH_STATE_COOKIE = "vb_oauth_state";
const OAUTH_NEXT_COOKIE = "vb_oauth_next";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

// A readable, non-authoritative marker that a session was stored, so the
// header's AccountArea asks /api/auth/me right after the sign-in redirect
// instead of assuming signed-out (owner, 2026-12-24: after Google returned,
// nothing showed the visitor was signed in). Carries no token itself; the
// session is still proven by the HttpOnly cookie server-side.
function sessionHintCookie() {
  return `${SESSION_HINT_COOKIE}=1; Secure; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
}

// The page to send the visitor back to: one path of this site, or null.
export function keptPath(value) {
  if (typeof value !== "string" || value.length > 500) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  // Same-shape check without a parse base host: a browser reads a backslash
  // as a slash (it could walk off-site) and control characters break URLs.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

export function oauthConfigured(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

// Reads the shipsite_session cookie, hashes it and looks the hash up in D1.
export async function getSession(request, env) {
  if (!env.DB) return null;
  const token = cookieMap(request)[SESSION_COOKIE] ?? "";
  if (!token || token.length > 200) return null;
  let row;
  try {
    row = await env.DB.prepare("SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?")
      .bind(await sha256Hex(token))
      .first();
  } catch {
    return null;
  }
  if (!row) return null;
  const expires = Date.parse(row.expires_at);
  if (Number.isFinite(expires) && expires < Date.now()) return null;
  return { sub: row.user_sub, email: row.user_email, sessionId: row.id };
}

async function googleStart(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!oauthConfigured(env)) return json({ error: "sign_in_not_connected" }, 503);
  const origin = url.origin;
  // AccountArea links with ?returnTo=…; keptPath accepts only a path of this site.
  const next = keptPath(url.searchParams.get("next") ?? url.searchParams.get("returnTo")) ?? "/account/";
  const state = await randomHex(16);
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  auth.searchParams.set("redirect_uri", origin + "/api/auth/google/callback");
  auth.searchParams.set("scope", "openid email profile");
  auth.searchParams.set("state", state);
  auth.searchParams.set("prompt", "select_account");
  const headers = new Headers({ Location: auth.toString(), "cache-control": "no-store" });
  headers.append("Set-Cookie", `${OAUTH_STATE_COOKIE}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
  headers.append("Set-Cookie", `${OAUTH_NEXT_COOKIE}=${encodeURIComponent(next)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`);
  return new Response(null, { status: 302, headers });
}

function base64UrlJson(part) {
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(atob(padded));
}

async function googleCallback(request, env, url) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  if (!oauthConfigured(env)) return json({ error: "sign_in_not_connected" }, 503);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);
  const cookies = cookieMap(request);
  const backWithError = (reason) =>
    redirect("/account/?signin=error", [clearCookie(OAUTH_STATE_COOKIE), clearCookie(OAUTH_NEXT_COOKIE)])
      .headers.get("Location")
      ? redirect(`/account/?signin=error&reason=${encodeURIComponent(reason)}`, [
          clearCookie(OAUTH_STATE_COOKIE),
          clearCookie(OAUTH_NEXT_COOKIE),
        ])
      : null;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !cookies[OAUTH_STATE_COOKIE] || cookies[OAUTH_STATE_COOKIE] !== state) {
    return backWithError("state");
  }

  let tokenResponse;
  try {
    const form = new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: url.origin + "/api/auth/google/callback",
      grant_type: "authorization_code",
    });
    tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
  } catch {
    return backWithError("network");
  }
  if (!tokenResponse.ok) return backWithError("token");
  let tokens;
  try {
    tokens = await tokenResponse.json();
  } catch {
    return backWithError("token");
  }
  const idToken = typeof tokens.id_token === "string" ? tokens.id_token : "";
  const payload = idToken.includes(".") ? (() => {
    try {
      return base64UrlJson(idToken.split(".")[1]);
    } catch {
      return null;
    }
  })() : null;
  if (!payload || payload.aud !== env.GOOGLE_CLIENT_ID || !payload.sub || !EMAIL_RE.test(payload.email ?? "")) {
    return backWithError("identity");
  }
  if (payload.email_verified === false) return backWithError("verified");

  const now = Date.now();
  const name = typeof payload.name === "string" ? payload.name.slice(0, 200) : "";
  const picture = typeof payload.picture === "string" ? payload.picture.slice(0, 500) : "";
  try {
    await env.DB.prepare(
      `INSERT INTO shipsite_users (google_sub, email, name, picture, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name,
         picture = excluded.picture, last_seen_at = excluded.last_seen_at`
    )
      .bind(payload.sub, payload.email, name, picture, now, now)
      .run();
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }

  const token = await randomHex(32);
  const sessionId = "ses_" + (await randomHex(12));
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(sessionId, await sha256Hex(token), payload.sub, payload.email, now, new Date(now + SESSION_TTL_MS).toISOString())
      .run();
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }

  const next = keptPath(decodeURIComponent(cookies[OAUTH_NEXT_COOKIE] ?? "")) ?? "/account/?signedin=1";
  return redirect(next, [
    sessionCookie(token),
    sessionHintCookie(),
    clearCookie(OAUTH_STATE_COOKIE),
    clearCookie(OAUTH_NEXT_COOKIE),
  ]);
}

// The account answer contract (owner-accounts.md, mirrored in AccountArea.tsx):
// a session answers {"signedIn": true, "user": {"email","name","picture"},
// "plan": "<tier>"|"free", "subscription": true|false}; no unexpired session
// answers 401 {"signedIn": false}. Sessions live in shipsite_sessions, written
// by this module and by the platform's auth module alike.
async function me(request, env) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await getSession(request, env);
  if (!session) return json({ signedIn: false }, 401);
  let user = null;
  try {
    user = await env.DB.prepare("SELECT email, name, picture FROM shipsite_users WHERE google_sub = ?")
      .bind(session.sub)
      .first();
  } catch {
    user = null;
  }
  let granted = [];
  try {
    granted = (await env.DB.prepare("SELECT plan_id, status, billing_period FROM orders WHERE session_google_sub = ?")
      .bind(session.sub)
      .all()).results ?? [];
  } catch {
    granted = [];
  }
  const plan = effectiveTier(granted);
  const active = granted.filter((row) => row?.status === "granted");
  const recurring = active.some((row) => /month|year|week|annual/i.test(String(row?.billing_period ?? "")));
  const oneTimeOnly =
    active.length > 0 && active.every((row) => /one.?time|lifetime|credit|single|pack/i.test(String(row?.billing_period ?? "")));
  const subscription = plan !== "free" && (recurring || !oneTimeOnly);
  return json({
    signedIn: true,
    user: {
      email: user?.email ?? session.email,
      name: user?.name ?? "",
      picture: user?.picture ?? "",
    },
    plan,
    subscription,
  });
}

async function logout(request, env) {
  if (request.method !== "POST" && request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const session = await getSession(request, env);
  if (session && env.DB) {
    try {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE id = ?").bind(session.sessionId).run();
    } catch {
      /* the cookie is cleared regardless */
    }
  }
  const cleared = [clearCookie(SESSION_COOKIE), clearCookie(SESSION_HINT_COOKIE)];
  // Browser navigation signs out with 303 (see-also, safe to follow); fetch
  // callers get JSON.
  if (request.method === "GET") return redirect("/", cleared, 303);
  return json({ ok: true }, 200, cleared);
}

export async function handleAuthRoutes(request, env) {
  const pathname = new URL(request.url).pathname;
  try {
    if (pathname === "/api/auth/google/start") return await googleStart(request, env, new URL(request.url));
    if (pathname === "/api/auth/google/callback") return await googleCallback(request, env, new URL(request.url));
    if (pathname === "/api/auth/config") return json({ sign_in_ready: oauthConfigured(env) });
    if (pathname === "/api/auth/me") return await me(request, env);
    if (pathname === "/api/auth/logout") return await logout(request, env);
    return json({ error: "not_found" }, 404);
  } catch (error) {
    console.error("auth-route-error:", error?.message ?? error);
    return json({ error: "auth_error" }, 500);
  }
}
