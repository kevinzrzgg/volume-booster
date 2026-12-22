// Google sign-in for the site's Worker (backend contract /api/auth/*).
// The buyer session cookie is __Host-vb_session; the OAuth state and the
// destination the visitor chose ride a second short-lived cookie. While
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not on the Worker yet,
// /api/auth/config answers sign_in_ready:false, /api/auth/google/start sends
// browsers back where they came from with ?sign_in=google_auth_not_configured
// (scripts get 409 JSON), and the wired flow turns on by itself once the
// owner's keys are saved.
import { activeTier, refreshPlan } from "./waffo.mjs";

const SESSION_COOKIE = "__Host-vb_session";
const STATE_COOKIE = "__Host-vb_oauth";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const noStore = { "cache-control": "no-store" };

function json(data, status, extra) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", ...noStore, ...extra });
  return new Response(JSON.stringify(data), { status, headers });
}

export function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function parseCookies(request) {
  const header = request.headers.get("cookie") ?? "";
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

// The in-memory limiter behind /start, /logout and /checkout (10/min per IP).
const buckets = new Map();
export function rateLimited(key, max, windowMs) {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5000) buckets.clear();
  return hits.length > max;
}

export function sign_in_ready(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function safeReturn(v) {
  if (typeof v !== "string" || !v.startsWith("/") || v.startsWith("//") || v.includes("\\")) return null;
  return v.slice(0, 300);
}

function backWithParam(back, key, value) {
  // back is site-relative (safeReturn guarantees "/"-prefixed, no "//", no "\\"),
  // so split it by hand instead of parsing it against any host.
  const hashAt = back.indexOf("#");
  const hash = hashAt >= 0 ? back.slice(hashAt) : "";
  const rest = hashAt >= 0 ? back.slice(0, hashAt) : back;
  const queryAt = rest.indexOf("?");
  const path = queryAt >= 0 ? rest.slice(0, queryAt) : rest;
  const sp = new URLSearchParams(queryAt >= 0 ? rest.slice(queryAt + 1) : "");
  sp.set(key, value);
  return path + "?" + sp.toString() + hash;
}

function redirect(back, status, cookies) {
  const headers = new Headers({ Location: back, "cache-control": "no-store" });
  for (const c of cookies ?? []) headers.append("Set-Cookie", c);
  return new Response(null, { status, headers });
}

// Reads the buyer session cookie and loads its row from D1. Returns
// { user_id, email, sessionId } or null.
export async function currentUser(env, request) {
  const sid = parseCookies(request)[SESSION_COOKIE];
  if (!sid || !env.DB) return null;
  const row = await env.DB
    .prepare("SELECT u.id AS user_id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?")
    .bind(sid)
    .first();
  if (!row) return null;
  if (new Date(row.expires_at + "Z").getTime() < Date.now()) return null;
  return { user_id: row.user_id, email: row.email, sessionId: sid };
}

// activeTier and refreshPlan live in backend/waffo.mjs (shared with the pay
// routes): activeTier reads the plan row and lapses an overdue renews_at;
// refreshPlan asks the provider for the subscription's current period end.

// Returns a Response for the /api/auth/* route, or null when the path is not
// one (the caller then falls through to the static site, whose 404 page is
// what an undefined /api path shows).
export async function handleAuth(request, env, path) {
  if (!path.startsWith("/api/auth/")) return null;
  const url = new URL(request.url);
  const ip = request.headers.get("cf-connecting-ip") ?? "";

  if (path === "/api/auth/config" && request.method === "GET") {
    return json({ sign_in_ready: sign_in_ready(env) }, 200);
  }

  if (path === "/api/auth/google/start" && request.method === "GET") {
    if (rateLimited(`start:${ip}`, 10, 60_000)) return json({ error: "too_many_requests" }, 429);
    const wantsHtml = (request.headers.get("accept") ?? "").includes("text/html");
    if (!sign_in_ready(env)) {
      const back = safeReturn(url.searchParams.get("return")) ?? "/";
      if (wantsHtml) return redirect(backWithParam(back, "sign_in", "google_auth_not_configured"), 302);
      return json({ error: "google_auth_not_configured" }, 409);
    }
    const back = safeReturn(url.searchParams.get("return")) ?? "/account/";
    const state = randomHex(16);
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
    const stateCookie = `${STATE_COOKIE}=${state}|${encodeURIComponent(back)}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`;
    return redirect(authUrl.toString(), 302, [stateCookie]);
  }

  if (path === "/api/auth/google/callback" && request.method === "GET") {
    const wantsHtml = (request.headers.get("accept") ?? "").includes("text/html");
    const code = url.searchParams.get("code") ?? "";
    const state = url.searchParams.get("state") ?? "";
    const cookies = parseCookies(request);
    const [cookieState, cookieBackRaw] = (cookies[STATE_COOKIE] ?? "").split("|");
    const cookieBack = safeReturn(decodeURIComponent(cookieBackRaw ?? "/")) ?? "/";
    if (!env.DB) return json({ error: "storage_unavailable" }, 503);
    if (!code || !state || cookieState !== state) {
      return wantsHtml
        ? redirect(backWithParam(cookieBack, "sign_in", "oauth_failed"), 302)
        : json({ error: "oauth_failed" }, 400);
    }
    let tokens, info;
    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: `${url.origin}/api/auth/google/callback`,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) throw new Error(`token_${tokenRes.status}`);
      tokens = await tokenRes.json();
      const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`);
      if (!infoRes.ok) throw new Error(`tokeninfo_${infoRes.status}`);
      info = await infoRes.json();
    } catch {
      return wantsHtml
        ? redirect(backWithParam(cookieBack, "sign_in", "oauth_failed"), 302)
        : json({ error: "oauth_failed" }, 400);
    }
    if (info.aud !== env.GOOGLE_CLIENT_ID || String(info.email_verified) !== "true" || Number(info.exp) * 1000 < Date.now()) {
      return wantsHtml
        ? redirect(backWithParam(cookieBack, "sign_in", "oauth_failed"), 302)
        : json({ error: "oauth_failed" }, 400);
    }
    await env.DB
      .prepare("INSERT INTO users (id, google_sub, email) VALUES (?, ?, ?) ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email")
      .bind(`usr_${randomHex(12)}`, String(info.sub), String(info.email))
      .run();
    const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ?").bind(String(info.sub)).first();
    const sid = `sess_${randomHex(24)}`;
    await env.DB
      .prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)")
      .bind(sid, user.id, new Date(Date.now() + SESSION_TTL_MS).toISOString())
      .run();
    const sessionCookie = `${SESSION_COOKIE}=${sid}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
    const clearedState = `${STATE_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
    return redirect(cookieBack, 302, [sessionCookie, clearedState]);
  }

  if (path === "/api/auth/me" && request.method === "GET") {
    const user = await currentUser(env, request);
    if (!user) return json({ signed_in: false, email: null, tier: "free" }, 200);
    // Bounded plan refresh: when the stored renewal edge is due, ask the
    // provider for the subscription's current period end before reading it.
    await refreshPlan(env, user.user_id).catch(() => {});
    const tier = await activeTier(env, user.user_id);
    return json({ signed_in: true, email: user.email, tier }, 200);
  }

  if (path === "/api/auth/logout" && request.method === "POST") {
    if (rateLimited(`logout:${ip}`, 10, 60_000)) return json({ error: "too_many_requests" }, 429);
    const sid = parseCookies(request)[SESSION_COOKIE];
    if (sid && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sid).run();
    const cleared = `${SESSION_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
    return json({ ok: true }, 200, { "set-cookie": cleared });
  }

  return null;
}
