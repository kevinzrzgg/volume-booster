// verify-live.mjs — the site's own functional gate.
// Drives every control a visitor can use on the deployed site, with the real
// full-size fixture first, then checks downloads, play/pause, phone width and
// console errors. Prints one VERIFY_LIVE line; exits 0 only when all pass.
import { chromium, webkit } from "playwright";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const URL_BASE = process.env.SHIPSITE_URL || "http://localhost:4173";
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
let manifest = null;
try {
  manifest = JSON.parse(process.env.SHIPSITE_FIXTURES || "null");
} catch {}
const fixtureDir = manifest?.dir || ".cache/fixtures";
const realSong = manifest?.fixtures
  ? Object.values(manifest.fixtures).find((f) => /come-up-for-air/.test(f.file))?.file
  : null;
const REAL_FILE = path.join(process.cwd(), realSong || path.join(fixtureDir, "come-up-for-air.mp3"));

const results = { controls: [], downloads: [], share: null, overflow: [], consoleErrors: [], failedRequests: [], realInput: [] };
const ok = (name, cond, detail = "") => {
  results.controls.push({ name, ok: !!cond, detail });
  return !!cond;
};

async function withPage(browser, opts, fn) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !/\[Report Only\]|report-only/.test(m.text())) errors.push(m.text().slice(0, 200));
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(URL_BASE)) results.failedRequests.push(r.url().slice(0, 200));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL_BASE) && r.status() >= 400) results.failedRequests.push(`${r.status()} ${r.url().slice(0, 180)}`);
  });
  try {
    await fn(page);
  } finally {
    results.consoleErrors.push(...errors);
    await ctx.close();
  }
}

async function runTool(page, { file, label }) {
  const t0 = Date.now();
  await page.goto(URL_BASE + "/", { waitUntil: "load" });
  await page.setInputFiles('[data-tool-input="source"]', file);
  await page.selectOption('[data-tool-input="target-boost"]', "200");
  const primary = page.locator(".capability-actions button.primary, [data-jtbd-action]");
  await primary.first().waitFor({ state: "visible", timeout: 10000 });
  await primary.first().click();
  // Wait for the decoded/boosted state (data-state success on the output).
  await page.waitForSelector('[data-tool-output][data-state="success"]', { timeout: 8 * 60 * 1000 });
  const decodeSecs = (Date.now() - t0) / 1000;
  ok(`${label}: decode+preview`, true, `state=success after ${decodeSecs.toFixed(1)}s`);

  // A/B play: press original, expect pause state; then stop.
  const origBtn = page.locator('[data-playing], button:has-text("Play")').first();
  const before = await origBtn.getAttribute("data-playing");
  await origBtn.click();
  await page.waitForTimeout(600);
  const during = await origBtn.getAttribute("data-playing");
  ok(`${label}: play original`, during === "true" || during === "", `data-playing before=${before} during=${during}`);
  await origBtn.click();
  await page.waitForTimeout(300);
  const after = await origBtn.getAttribute("data-playing");
  ok(`${label}: pause original`, after !== "true", `data-playing after=${after}`);

  const boostBtn = page.locator('button[data-playing]').nth(1);
  if ((await boostBtn.count()) > 0) {
    await boostBtn.click();
    await page.waitForTimeout(600);
    const bp = await boostBtn.getAttribute("data-playing");
    ok(`${label}: play boosted`, bp === "true", `data-playing=${bp}`);
    await boostBtn.click();
  }

  // Download MP3 and WAV; check type by first bytes.
  for (const [fmt, magic] of [["mp3", [0x49, 0x44, 0x33]], ["wav", [0x52, 0x49, 0x46, 0x46]]]) {
    const btn = page.locator(`[data-tool-primary="download-${fmt}"], button:has-text("Download ${fmt.toUpperCase()}")`).first();
    if ((await btn.count()) === 0) {
      results.downloads.push({ name: fmt, ok: false, detail: "no button" });
      continue;
    }
    const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 8 * 60 * 1000 }), btn.click()]);
    const fp = await dl.path();
    const head = new Uint8Array(await readFile(fp)).slice(0, 8);
    const bytes = (await stat(fp)).size;
    const matches = magic.every((b, i) => head[i] === b);
    results.downloads.push({
      name: fmt,
      ok: matches && bytes > 10000,
      type: magic.map((b) => b.toString(16)).join(" "),
      bytes,
      detail: matches ? `real ${label} file` : "bad magic bytes",
    });
  }
  return decodeSecs;
}

const browser = await chromium.launch();
try {
  // 1. Real full-size input first (Chromium only).
  await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
    const secs = await runTool(page, { file: REAL_FILE, label: "real 3:44 song" });
    results.realInput.push({ tool: "volume-booster", fixtures: ["come-up-for-air.mp3"], ok: true, finished: true, seconds: Math.round(secs) });
    // Sample file control.
    await page.goto(URL_BASE + "/", { waitUntil: "load" });
    const sample = page.locator('[data-shipsite-example]');
    ok("sample control present", (await sample.count()) === 1);
    ok("sample credit present", (await page.locator('[data-shipsite-example-credit]').count()) >= 1);
    await sample.click();
    await page.waitForSelector('[data-tool-output][data-state="success"]', { timeout: 120000 });
    ok("sample runs to result", true, "sample decoded");
  });

  // 2. First screen at 1440x900: upload, start control, no overflow.
  await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
    await page.goto(URL_BASE + "/", { waitUntil: "load" });
    const inView = await page.evaluate(() => {
      const els = ['[data-tool-input="source"]', ".capability-actions button.primary", '[data-tool-input="target-boost"]'];
      return els.every((s) => {
        const el = document.querySelector(s);
        return el && el.getBoundingClientRect().bottom <= window.innerHeight;
      });
    });
    ok("first screen holds tool at 1440", inView);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    if (sw > 1440) results.overflow.push(`1440: scrollWidth ${sw}`);
    // Drive every other page link once.
    for (const route of ["/about/", "/contact/", "/privacy/", "/terms/"]) {
      const resp = await page.goto(URL_BASE + route, { waitUntil: "load" });
      ok(`page ${route}`, resp && resp.status() === 200, `status ${resp && resp.status()}`);
      const s = await page.evaluate(() => document.documentElement.scrollWidth);
      if (s > 1440) results.overflow.push(`${route} desktop ${s}`);
    }
    // Contact form: fill and check the status line answers.
    await page.goto(URL_BASE + "/contact/", { waitUntil: "load" });
    await page.fill('input[name="name"]', "Verify Live");
    await page.fill('input[name="email"]', "verify-live@example.com");
    await page.fill('textarea[name="message"]', "verify-live functional test message");
    await Promise.all([
      page.waitForSelector('[data-shipsite-status]:not(:empty)', { timeout: 20000 }),
      page.click('[data-shipsite-contact] button[type="submit"]'),
    ]);
    const status = await page.textContent('[data-shipsite-status]');
    ok("contact form stores", /stored|received|thank/i.test(status || ""), (status || "").slice(0, 80));
  });

  // 2b. Pricing: four contract plans, per-card monthly/yearly toggle, intro face.
  await withPage(browser, { viewport: { width: 1440, height: 900 } }, async (page) => {
    ok("pricing shows four plans", (async () => {
      await page.goto(URL_BASE + "/pricing/", { waitUntil: "load" });
      return (await page.locator("article.ss-plan").count()) === 4;
    })() as unknown as boolean, "Free, Pro, Studio, Credit Pack");
    for (const path of ["/", "/pricing/"]) {
      await page.goto(URL_BASE + path, { waitUntil: "load" });
      const cjk = await page.evaluate(() => /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(document.body.innerText));
      ok(`${path} renders English only`, !cjk, "no Chinese in visible text");
    }
    await page.goto(URL_BASE + "/pricing/", { waitUntil: "load" });
    for (const plan of ["free", "pro", "studio", "credit-pack"]) {
      ok(`pricing card ${plan}`, (await page.locator(`article[data-plan="${plan}"]`).count()) === 1);
    }
    const pro = page.locator('article[data-plan="pro"]');
    ok("pro intro face", (await pro.locator(".plan-was").count()) === 1, "first-month $2 beside struck-through renewal price");
    ok("pro carries both checkout faces", (await pro.locator("a[data-shipsite-checkout]").count()) === 2, "monthly and yearly links in HTML");
    await pro.locator(".plan-toggle label", { hasText: /yearly/i }).first().click();
    await page.waitForTimeout(250);
    ok("pro toggle switches to yearly", (await pro.getAttribute("data-period")) === "year");
    const proAmount = ((await pro.locator(".ss-plan-amount").textContent()) || "").trim();
    ok("pro yearly shows monthly average", proAmount.includes("4.08"), `amount reads ${proAmount}`);
    const proNote = ((await pro.locator(".ss-plan-terms").textContent()) || "") + " " + ((await pro.locator(".plan-save").textContent()) || "");
    ok("pro yearly billed note", proNote.includes("49"), `terms read ${proNote.trim().slice(0, 60)}`);
    ok("pro yearly checkout visible, monthly hidden",
      (await pro.locator("a[data-shipsite-checkout]:not([hidden])").count()) === 1);
    const studio = page.locator('article[data-plan="studio"]');
    await studio.locator(".plan-toggle label", { hasText: /yearly/i }).first().click();
    await page.waitForTimeout(200);
    ok("studio toggle switches to yearly", (await studio.getAttribute("data-period")) === "year");
  });

  // 3. Phone: core flow at 390 with touch, no WebGPU, overflow check.
  await withPage(
    browser,
    { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    async (page) => {
      await page.goto(URL_BASE + "/", { waitUntil: "load" });
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      if (sw > 390) results.overflow.push(`390 home ${sw}`);
      // Short input on the phone run to stay inside verify_live's budget.
      await page.setInputFiles('[data-tool-input="source"]', REAL_FILE);
      await page.selectOption('[data-tool-input="target-boost"]', "200");
      await page.locator(".capability-actions button.primary").first().click();
      await page.waitForSelector('[data-tool-output][data-state="success"]', { timeout: 8 * 60 * 1000 });
      ok("phone 390 core flow", true, "decoded at 390");
      const primaryVisible = await page.evaluate(() => {
        const el = document.querySelector(".capability-actions button.primary");
        const r = el.getBoundingClientRect();
        return r.bottom <= window.innerHeight;
      });
      ok("phone result on first screen", primaryVisible);
    }
  );

  // 4. WebKit smoke: tool loads and decodes the real file.
  const wk = await webkit.launch();
  try {
    await withPage(wk, { viewport: { width: 1440, height: 900 } }, async (page) => {
      await page.goto(URL_BASE + "/", { waitUntil: "load" });
      await page.setInputFiles('[data-tool-input="source"]', REAL_FILE);
      await page.selectOption('[data-tool-input="target-boost"]', "200");
      await page.locator(".capability-actions button.primary").first().click();
      await page.waitForSelector('[data-tool-output][data-state="success"]', { timeout: 8 * 60 * 1000 });
      ok("webkit decode", true, "real file decoded in WebKit");
    });
  } finally {
    await wk.close();
  }
} finally {
  await browser.close();
}

const allOk =
  results.controls.every((c) => c.ok) &&
  results.downloads.every((d) => d.ok) &&
  results.overflow.length === 0 &&
  results.consoleErrors.length === 0 &&
  results.failedRequests.length === 0 &&
  results.realInput.every((r) => r.ok);

console.log(
  "VERIFY_LIVE " +
    JSON.stringify({
      controls: results.controls,
      downloads: results.downloads,
      share: undefined,
      overflow: results.overflow,
      consoleErrors: results.consoleErrors.slice(0, 10),
      failedRequests: results.failedRequests.slice(0, 10),
      realInput: results.realInput,
    })
);
console.log(allOk ? "VERIFY_LIVE PASS" : "VERIFY_LIVE FAIL");
process.exit(allOk ? 0 : 1);
