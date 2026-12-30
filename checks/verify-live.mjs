// checks/verify-live.mjs — Volume Booster's own functional gate.
//
// Runs against the deployed site (SHIPSITE_URL) in the browser SHIPSITE_BROWSER
// names ("chromium" | "webkit"). Chromium also repeats the core flow in a phone
// context (390x844, touch, isMobile, WebGPU deleted) because that is how most
// visitors arrive.
//
// It drives the real job end to end and checks what the visitor sees:
//   tool on the first screen → not-ready press opens the picker → decode → fader
//   (keyboard + the acceptance probe's synthetic change) → live readout → preset →
//   Download MP3 (real download, magic bytes) → Download WAV (RIFF, duration vs
//   input) → play/pause both ways → result audio play/seek/pause → More options
//   quality select → sample run → bad-file error + recovery → first-screen rects
//   after a run → every route (overflow, CJK-free, h1) → pricing contract figures
//   → held checkout lands on a friendly page → sign-in entry opens Google → 404
//   page → pay probes → contact form stores the message.
//
// Prints one VERIFY_LIVE line; exits 0 only when everything passed.

import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/+$/, "");
const WHICH = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(2);
}

const ROUTES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/account/"];
const out = { controls: [], downloads: [], overflow: [], consoleErrors: [], failedRequests: [] };
let fails = 0;
const rec = (name, ok, detail) => {
  out.controls.push({ name, ok: !!ok, detail: String(detail ?? "").slice(0, 190) });
  if (!ok) fails += 1;
};

function watch(page) {
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/report-only|delivered in report-only/i.test(t)) return;
    if (out.consoleErrors.length < 25) out.consoleErrors.push(t.slice(0, 240));
  });
  page.on("requestfailed", (r) => {
    const u = r.url();
    const hd = r.headers() || {};
    if (hd["next-router-prefetch"] || hd.purpose === "prefetch") return; // Next.js prefetch aborts are noise
    if (u.startsWith(BASE) && out.failedRequests.length < 25)
      out.failedRequests.push(`FAILED ${(r.failure() && r.failure().errorText) || ""} ${u.slice(0, 200)}`);
  });
  page.on("response", (r) => {
    const u = r.url();
    if (u.startsWith(BASE) && r.status() >= 400 && out.failedRequests.length < 25)
      out.failedRequests.push(`${r.status()} ${u.slice(0, 200)}`);
  });
}

// --- fixtures: a real 20 s stereo WAV (peak ≈ -26 dBFS) and a .txt that must be refused ---
const RATE = 44100;
const SECONDS = 20;
const FIX = path.join(process.cwd(), ".cache", "fixtures");
fs.mkdirSync(FIX, { recursive: true });
const WAV_FIX = path.join(FIX, "verify-quiet.wav");
const TXT_FIX = path.join(FIX, "not-audio.txt");

function makeWav(file, seconds, amp) {
  const frames = Math.floor(RATE * seconds);
  const dataSize = frames * 4; // stereo, 16-bit
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  const fade = Math.floor(RATE * 0.25);
  for (let i = 0; i < frames; i++) {
    const t0 = i / RATE;
    let v = amp * (Math.sin(2 * Math.PI * 220 * t0) * 0.7 + Math.sin(2 * Math.PI * 332 * t0) * 0.3);
    if (i < fade) v *= i / fade;
    if (i > frames - fade) v *= Math.max(0, (frames - i) / fade);
    const s = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    buf.writeInt16LE(s, 44 + i * 4);
    buf.writeInt16LE(s, 44 + i * 4 + 2);
  }
  fs.writeFileSync(file, buf);
}
if (!fs.existsSync(WAV_FIX)) makeWav(WAV_FIX, SECONDS, 0.05);
if (!fs.existsSync(TXT_FIX)) fs.writeFileSync(TXT_FIX, "This is a text file, not an audio file — the tool must refuse it.\n");

function wavInfo(file) {
  const b = fs.readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "RIFF") return null;
  let p = 12;
  let fmt = null;
  let off = -1;
  let size = 0;
  while (p + 8 <= b.length) {
    const id = b.toString("ascii", p, p + 4);
    const sz = b.readUInt32LE(p + 4);
    if (id === "fmt ") fmt = { ch: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    else if (id === "data") {
      off = p + 8;
      size = sz;
    }
    p += 8 + sz + (sz % 2);
    if (sz === 0) break;
  }
  if (!fmt || off < 0 || fmt.bits !== 16) return null;
  return { rate: fmt.rate, dur: size / (fmt.rate * (fmt.bits / 8) * fmt.ch) };
}

const waitReady = (page) =>
  page.waitForFunction(() => {
    const b = document.querySelector("[data-tool-primary]");
    return !!b && !b.getAttribute("aria-disabled") && /Download MP3/.test(b.textContent || "");
  }, null, { timeout: 60000 });

const waitSuccess = (page) =>
  page.waitForFunction(
    () => document.querySelector('[data-capability="boost-gain"]')?.getAttribute("data-state") === "success",
    null,
    { timeout: 120000 },
  );

async function setGain(page, pct) {
  await page.locator('[data-tool-input="gain"]').evaluate((el, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, pct);
}

async function drivePlay(page, label, name) {
  const loc = page.locator(".actions-row button", { hasText: name }).first();
  if (!(await loc.count())) {
    rec(`${label}: ${name} button`, false, "missing");
    return;
  }
  const h = await loc.elementHandle();
  await h.click();
  await page.waitForTimeout(600);
  const l1 = ((await h.textContent()) || "").trim();
  await h.click();
  await page.waitForTimeout(300);
  const l2 = ((await h.textContent()) || "").trim();
  rec(`${label}: ${name} plays then pauses`, /pause/i.test(l1) && !/pause/i.test(l2), `${l1} → ${l2}`);
}

async function grab(page, trigger, file, kind, name) {
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 180000 }), trigger()]);
  await d.saveAs(file);
  const b = fs.readFileSync(file);
  const magic =
    kind === "wav"
      ? b.toString("ascii", 0, 4) === "RIFF"
      : (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
  const min = kind === "wav" ? 200000 : 20000;
  out.downloads.push({ name, ok: magic && b.length > min, type: kind === "wav" ? "RIFF/WAVE" : magic ? "MPEG audio" : "unknown", bytes: b.length });
  if (!(magic && b.length > min)) fails += 1;
}

async function sweep(page, label) {
  for (const route of ROUTES) {
    await page.goto(BASE + route, { waitUntil: "load", timeout: 60000 });
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      text: document.body.innerText,
      h1: (document.querySelector("h1") || {}).textContent || "",
    }));
    if (m.sw > m.iw + 2) out.overflow.push({ route, width: m.iw, scrollWidth: m.sw });
    const cjk = (m.text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    rec(`${label}: no CJK on ${route}`, cjk === 0, `${cjk} chars, scrollWidth ${m.sw}/${m.iw}`);
    rec(`${label}: h1 on ${route}`, String(m.h1).trim().length > 0, String(m.h1).trim().slice(0, 60));
  }
}

async function coreFlow(type, label) {
  const browser = await type.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  watch(page);
  const url = (p) => BASE + p;
  try {
    await page.goto(url("/"), { waitUntil: "load", timeout: 60000 });
    await page.locator('[data-capability="boost-gain"]').waitFor({ state: "visible", timeout: 20000 });
    rec(`${label}: header + footer render`, (await page.locator("header").count()) > 0 && (await page.locator("footer").count()) > 0, "chrome");
    rec(`${label}: skip link to main`, (await page.locator('a.ss-skip[href="#main"]').count()) >= 1, "a.ss-skip");
    rec(`${label}: contact email in footer`, (await page.locator('footer a[href^="mailto:"]').count()) >= 1, "mailto link");

    const first = await page.evaluate(() => {
      const t = document.querySelector('[data-capability="boost-gain"]')?.getBoundingClientRect();
      const p = document.querySelector("[data-tool-primary]")?.getBoundingClientRect();
      return { vh: window.innerHeight, toolTop: t ? Math.round(t.top) : -1, primaryBottom: p ? Math.round(p.bottom) : -1 };
    });
    rec(`${label}: tool + start on first screen`, first.toolTop >= 0 && first.toolTop < first.vh && first.primaryBottom > 0 && first.primaryBottom <= first.vh + 2, JSON.stringify(first));

    const primary = page.locator("[data-tool-primary]");
    const nrLabel = ((await primary.textContent()) || "").trim();
    const nrAria = await primary.getAttribute("aria-disabled");
    rec(`${label}: primary not-ready state`, nrAria === "true" && /Choose a file/i.test(nrLabel), `${nrLabel} / aria-disabled=${nrAria}`);
    let chooser = null;
    const chooserP = page.waitForEvent("filechooser", { timeout: 8000 }).then((c) => ((chooser = c), true)).catch(() => false);
    await primary.click();
    const opened = await chooserP;
    rec(`${label}: not-ready press opens picker`, opened, chooser ? "filechooser" : "no answer");
    if (chooser) await chooser.setFiles(WAV_FIX);
    else await page.setInputFiles('[data-tool-input="source"]', WAV_FIX);
    await waitReady(page);
    rec(`${label}: file decodes → primary ready`, true, "Download MP3");

    const readout = (((await page.locator("#meter-label").textContent().catch(() => "")) || "")).trim();
    rec(`${label}: meter readout live`, readout.length > 3, readout.slice(0, 60));

    const range = page.locator('[data-tool-input="gain"]');
    const g0 = await range.inputValue();
    await range.focus();
    for (let i = 0; i < 5; i++) await range.press("ArrowRight");
    const g1 = await range.inputValue();
    rec(`${label}: fader keyboard adjusts`, Number(g1) === Number(g0) + 50, `${g0} → ${g1}`);
    await setGain(page, 350);
    const num350 = (((await page.locator(".gain-num").textContent()) || "")).trim();
    rec(`${label}: live readout follows fader (350)`, num350 === "350", num350);
    const preset = page.locator(".presets button").nth(1);
    const pt = ((await preset.textContent()) || "").trim();
    await preset.click();
    await page.waitForTimeout(300);
    const numP = (((await page.locator(".gain-num").textContent()) || "")).trim();
    rec(`${label}: preset applies`, numP !== "" && numP !== "350", `${pt} → ${numP}`);
    await setGain(page, 200);

    await grab(page, () => primary.click(), path.join(FIX, `dl-${label}.mp3`), "mp3", `mp3-${label}`);
    await waitSuccess(page);
    rec(`${label}: boost + encode completes`, (await page.locator("p.dl-note").count()) > 0, "dl-note shown");
    await grab(page, () => page.locator('button:has-text("Download WAV")').click(), path.join(FIX, `dl-${label}.wav`), "wav", `wav-${label}`);
    const info = wavInfo(path.join(FIX, `dl-${label}.wav`));
    rec(`${label}: wav duration matches input`, !!info && Math.abs(info.dur - SECONDS) < 0.5, info ? `${info.dur.toFixed(2)}s vs ${SECONDS}s @${info.rate}Hz` : "parse failed");

    const upnext = page.locator(".upnext");
    if (await upnext.count()) {
      const ut = (((await upnext.textContent()) || "")).replace(/\s+/g, " ").trim();
      const uh = await upnext.locator("a").first().getAttribute("href");
      rec(`${label}: upnext names the entry offer`, /\$1/.test(ut) && uh === "/pricing/", ut.slice(0, 70));
    } else rec(`${label}: upnext after result`, false, "no .upnext card");

    await drivePlay(page, label, "Play original");
    await drivePlay(page, label, "Play boosted");

    const audio = page.locator("audio.result-audio");
    if (await audio.count()) {
      const st = await audio.evaluate(async (el) => {
        el.muted = true;
        try {
          await el.play();
        } catch (e) {
          return { err: String(e) };
        }
        await new Promise((r) => setTimeout(r, 700));
        const a = { paused: el.paused, t: el.currentTime };
        el.currentTime = 5;
        await new Promise((r) => setTimeout(r, 300));
        const seek = el.currentTime;
        el.pause();
        return { ...a, seek, pausedAfter: el.paused };
      });
      rec(`${label}: result audio plays + seeks + pauses`, !st.err && st.paused === false && st.t > 0 && st.seek > 4.5 && st.pausedAfter === true, JSON.stringify(st).slice(0, 100));
    } else rec(`${label}: result audio present`, false, "no audio.result-audio after export");

    await page.locator("details.more-options summary").click();
    const q = page.locator("#mp3-quality");
    await q.selectOption({ value: "192" });
    rec(`${label}: mp3 quality select`, (await q.inputValue()) === "192", "192 kbps");
    rec(`${label}: sample credit present`, (await page.locator("[data-shipsite-example-credit]").count()) >= 1, "data-shipsite-example-credit");
    try {
      const waveBefore = await page.locator("div.wave").first().innerHTML();
      await page.locator("[data-shipsite-example]").click();
      await page.waitForFunction(
        (prev) =>
          /maple-leaf-rag/i.test(document.querySelector('[data-capability="boost-gain"]')?.textContent || "") ||
          (document.querySelector("div.wave") || {}).innerHTML !== prev,
        waveBefore,
        { timeout: 90000 },
      );
      rec(`${label}: sample runs to a result`, true, "sample decoded");
    } catch {
      rec(`${label}: sample runs to a result`, false, "sample did not load/decode in 90s");
    }
    await page.locator("details.more-options summary").click();

    await page.setInputFiles('[data-tool-input="source"]', TXT_FIX);
    await page.waitForFunction(() => (((document.querySelector("p.error-line") || {}).textContent) || "").length > 3, null, { timeout: 20000 });
    const errText = (((await page.locator("p.error-line").textContent()) || "")).trim();
    const errState = await page.locator('[data-capability="boost-gain"]').getAttribute("data-state");
    rec(`${label}: bad file → error by the control`, /MP3|WAV/i.test(errText) && errState === "runtime_error", `${errState}: ${errText.slice(0, 70)}`);
    await page.setInputFiles('[data-tool-input="source"]', WAV_FIX);
    await waitReady(page);
    rec(`${label}: recovers after error`, true, "ready again, no reload");

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const rects = await page.evaluate(() => {
      const vh = window.innerHeight;
      const sels = ['[data-tool-input="source"]', '[data-tool-input="gain"]', "[data-tool-primary]", ".actions-row", ".more-options"];
      return {
        vh,
        els: sels.map((s) => {
          const el = document.querySelector(s);
          if (!el) return { s, missing: true };
          const r = el.getBoundingClientRect();
          return { s, bottom: Math.round(r.bottom) };
        }),
      };
    });
    const bad = rects.els.filter((e) => e.missing || e.bottom > rects.vh + 2);
    rec(`${label}: first screen holds after a run`, bad.length === 0, JSON.stringify(rects.els));

    await sweep(page, label);

    await page.goto(url("/pricing/"), { waitUntil: "load", timeout: 60000 });
    const cards = await page.locator("article.ss-plan").count();
    rec(`${label}: pricing shows the 3 contract tiers`, cards === 3, `${cards} cards`);
    const proT = (((await page.locator('article.ss-plan[data-plan="pro"]').textContent()) || "")).replace(/\s+/g, " ");
    rec(`${label}: pro intro $1 first month`, proT.includes("$1") && /first month/i.test(proT), proT.slice(0, 90));
    rec(`${label}: pro renewal $6 stated`, proT.includes("$6"), "");
    const annualT = (((await page.locator('article.ss-plan[data-plan="pro-annual"]').textContent()) || "")).replace(/\s+/g, " ");
    rec(`${label}: annual $60/yr with saving`, annualT.includes("$60") && /17%/.test(annualT), annualT.slice(0, 90));
    const freeT = (((await page.locator('article.ss-plan[data-plan="free"]').textContent()) || "")).replace(/\s+/g, " ");
    rec(`${label}: free limits stated`, /1 (source )?file per task/i.test(freeT) && /MP3/.test(freeT) && /WAV/.test(freeT), freeT.slice(0, 90));
    const proHref = await page.locator('article.ss-plan[data-plan="pro"] a[href*="checkout"]').first().getAttribute("href");
    rec(`${label}: pro CTA targets its own checkout`, /plan=pro(&|$)/.test(proHref || ""), proHref || "none");
    try {
      await page.locator('article.ss-plan[data-plan="pro"] a[href*="checkout"]').first().click();
      const paused = await page
        .waitForFunction(() => (document.body.innerText.match(/[^\n]*paused[^\n]*/i) || [""])[0], null, { timeout: 30000 })
        .then((h) => h.jsonValue())
        .catch(() => "");
      rec(`${label}: held checkout lands on a friendly page`, String(paused).length > 5, String(paused).slice(0, 90));
    } catch {
      rec(`${label}: held checkout lands on a friendly page`, false, "no paused notice after CTA");
    }
    await page.goBack();

    await page.goto(url("/"), { waitUntil: "load", timeout: 60000 });
    const signIn = page.locator("a[data-shipsite-google-login]").first();
    if (await signIn.count()) {
      const href = await signIn.getAttribute("href");
      const resp = await page.request.get(url(href), { maxRedirects: 0 });
      const loc = resp.headers()["location"] || "";
      rec(`${label}: sign-in entry opens Google`, resp.status() === 302 && /accounts\.google\.com/.test(loc), `${resp.status()} → ${loc.slice(0, 70)}`);
    } else rec(`${label}: sign-in entry present`, false, "no a[data-shipsite-google-login] in the header");

    const r404 = await page.request.get(url("/no-such-page/"));
    const body404 = await r404.text();
    rec(`${label}: 404 is an HTML page with a way home`, r404.status() === 404 && /<h1|404/.test(body404) && /href="\/"/.test(body404), `status ${r404.status()}, len ${body404.length}`);
    const st = await page.request.get(url("/api/pay/status")).then((r) => r.json()).catch(() => null);
    rec(`${label}: pay status keysBound`, !!st && st.keysBound === true, JSON.stringify(st).slice(0, 110));
    const pl = await page.request.get(url("/api/pay/plan")).then((r) => r.text()).catch(() => "");
    rec(`${label}: plan endpoint matches contract`, /free/i.test(pl) && /pro/i.test(pl) && /200/.test(pl) && /\$1|first month|intro/i.test(pl), pl.slice(0, 110));

    await page.goto(url("/contact/"), { waitUntil: "load", timeout: 60000 });
    await page.fill('input[name="name"]', "Verify Live");
    await page.fill('input[name="email"]', "verify-live@example.com");
    await page.fill('textarea[name="message"]', "verify-live functional test message — please ignore.");
    await Promise.all([
      page.waitForFunction(() => (((document.querySelector("[data-shipsite-status]") || {}).textContent) || "").length > 3, null, { timeout: 30000 }),
      page.locator('[data-shipsite-contact] button[type="submit"]').click(),
    ]);
    const status = (((await page.locator("[data-shipsite-status]").textContent()) || "")).trim();
    rec(`${label}: contact stores the message`, /stored|sent|thank/i.test(status), status.slice(0, 80));
  } catch (e) {
    rec(`${label}: flow completed without a fatal`, false, String(e).slice(0, 170));
  } finally {
    await ctx.close();
    await browser.close();
  }
}

async function phoneFlow(type) {
  const browser = await type.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    delete Navigator.prototype.gpu;
  });
  const page = await ctx.newPage();
  watch(page);
  try {
    await page.goto(BASE + "/", { waitUntil: "load", timeout: 60000 });
    await page.locator('[data-capability="boost-gain"]').waitFor({ state: "visible", timeout: 20000 });
    const m0 = await page.evaluate(() => {
      const t = document.querySelector('[data-capability="boost-gain"]').getBoundingClientRect();
      const p = document.querySelector("[data-tool-primary]").getBoundingClientRect();
      return { vh: window.innerHeight, toolTop: Math.round(t.top), primaryBottom: Math.round(p.bottom) };
    });
    rec("phone: tool + start on first screen", m0.toolTop < m0.vh && m0.primaryBottom <= m0.vh + 2, JSON.stringify(m0));
    await page.setInputFiles('[data-tool-input="source"]', WAV_FIX);
    await waitReady(page);
    await grab(page, () => page.locator("[data-tool-primary]").click(), path.join(FIX, "dl-phone.mp3"), "mp3", "mp3-phone");
    await waitSuccess(page);
    await drivePlay(page, "phone", "Play original");
    await sweep(page, "phone");
  } catch (e) {
    rec("phone: core flow completed", false, String(e).slice(0, 170));
  } finally {
    await ctx.close();
    await browser.close();
  }
}

(async () => {
  const type = WHICH === "webkit" ? webkit : chromium;
  await coreFlow(type, WHICH);
  if (WHICH !== "webkit") await phoneFlow(type);
  rec("no console errors", out.consoleErrors.length === 0, (out.consoleErrors[0] || "").slice(0, 120));
  rec("no failed same-origin requests", out.failedRequests.length === 0, (out.failedRequests[0] || "").slice(0, 120));
  fails += out.overflow.length;
  console.log("VERIFY_LIVE " + JSON.stringify(out));
  process.exit(fails === 0 ? 0 : 1);
})().catch((e) => {
  console.error(String(e));
  console.log("VERIFY_LIVE " + JSON.stringify({ ...out, fatal: String(e).slice(0, 240) }));
  process.exit(1);
});
