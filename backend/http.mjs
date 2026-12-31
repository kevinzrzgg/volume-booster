// backend/http.mjs — small shared helpers for the site's /api routes.

export function json(data, status = 200, cookies = []) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(data), { status, headers });
}

export function redirect(location, cookies = [], status = 302) {
  const headers = new Headers({ Location: location, "cache-control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status, headers });
}

export function cookieMap(request) {
  const header = request.headers.get("cookie") ?? "";
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) {
      const name = part.slice(0, i).trim();
      try {
        out[name] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        out[name] = part.slice(i + 1).trim();
      }
    }
  }
  return out;
}

export function sessionCookie(token) {
  return `shipsite_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${30 * 24 * 60 * 60}`;
}

export function clearCookie(name) {
  return `${name}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return hexOf(new Uint8Array(digest));
}

export function randomHex(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return hexOf(buf);
}

function hexOf(bytes) {
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return out;
}

// The page to send the buyer back to: a path of this site, or null.
// (owner-accounts.md's keptPath, copied as it is written there.)
export function keptPath(value) {
  if (typeof value !== "string" || value.length > 512) return null;
  // One leading "/", never "//" or "/" and a backslash; no backslash, whitespace, control character or %5C anywhere.
  if (!/^\/(?![\/\\])/.test(value) || /[\\\s\u0000-\u001f\u007f]|%5c/i.test(value) || /^\/%2f/i.test(value)) return null;
  return value;
}

// base64url (unpadded) of a hex digest — the order reference format the
// selling funnel contract pins: base64url SHA-256 of the provider's opaque id.
export function base64urlFromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
