// checks/measure-audio-output.mjs — end-to-end DSP measurements of the real tool.
//
// Runs the deployed tool (SHIPSITE_URL) on real inputs, downloads what a visitor
// would download, and measures it:
//   - a quiet file (peak -26 dBFS) at the default 200%: the boost must land within
//     a few dB of the requested gain (20·log10(2) = 6.0 dB), limiter transparent;
//   - loud files (peak -1.4 dBFS) at 200% and 300%: the limiter must hold the peak
//     under 0 dBFS (ceiling ≈ -0.3 dBFS) — a hard clip would rail at 0 dBFS;
//   - durations must match the input (no trimmed or stretched output);
//   - MP3 exports must be real MPEG and duration-correct (frame walk).
// Prints one MEASURE line per bound; exits 0 only when all hold.

import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/+$/, "");
if (!BASE) {
  console.error("SHIPSITE_URL is required");
  process.exit(2);
}

const RATE = 44100;
const SECONDS = 12;
const FIX = path.join(process.cwd(), ".cache", "fixtures");
fs.mkdirSync(FIX, { recursive: true });
const QUIET = path.join(FIX, "measure-quiet.wav");
const LOUD = path.join(FIX, "measure-loud.wav");

function makeWav(file, seconds, amp) {
  const frames = Math.floor(RATE * seconds);
  const dataSize = frames * 4;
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
makeWav(QUIET, SECONDS, 0.05);
makeWav(LOUD, SECONDS, 0.85);

function wavParse(file) {
  const b = fs.readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "RIFF") return null;
  let p = 12;
  let ch = 0, rate = 0, bits = 0, off = -1, size = 0;
  while (p + 8 <= b.length) {
    const id = b.toString("ascii", p, p + 4);
    const sz = b.readUInt32LE(p + 4);
    if (id === "fmt ") {
      ch = b.readUInt16LE(p + 10);
      rate = b.readUInt32LE(p + 12);
      bits = b.readUInt16LE(p + 22);
    } else if (id === "data") {
      off = p + 8;
      size = sz;
    }
    p += 8 + sz + (sz % 2);
    if (sz === 0) break;
  }
  if (!ch || off < 0 || bits !== 16) return null;
  let peak = 0, sum = 0, n = 0;
  const end = off + size;
  for (let o = off; o + 1 < end; o += 2) {
    const v = b.readInt16LE(o);
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
    sum += v * v;
    n++;
  }
  return { dur: size / (rate * (bits / 8) * ch), rate, peak: peak / 32768, rms: Math.sqrt(sum / n) / 32768 };
}

function mp3Duration(file) {
  const b = fs.readFileSync(file);
  let start = 0;
  if (b.toString("ascii", 0, 3) === "ID3") {
    const size = ((b[6] & 0x7f) << 21) | ((b[7] & 0x7f) << 14) | ((b[8] & 0x7f) << 7) | (b[9] & 0x7f);
    start = 10 + size;
  }
  const BR = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const SR = [44100, 48000, 32000];
  let p = start, samples = 0, sr = null, misses = 0;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0) {
      p += 1;
      if (++misses > 8192) break;
      continue;
    }
    const h1 = b[p + 1], h2 = b[p + 2];
    const ver = (h1 >> 3) & 3, layer = (h1 >> 1) & 3, br = (h2 >> 4) & 15, sri = (h2 >> 2) & 3;
    if (ver !== 3 || layer !== 1 || br === 0 || br === 15 || sri === 3) {
      p += 1;
      if (++misses > 8192) break;
      continue;
    }
    if (sr === null) sr = SR[sri];
    samples += 1152;
    misses = 0;
    p += Math.floor((144 * BR[br] * 1000) / SR[sri]) + ((h2 >> 1) & 1);
  }
  return sr ? samples / sr : null;
}

const lines = [];
let okAll = true;
const dB = (lin) => 20 * Math.log10(Math.max(lin, 1e-9));
const M = (name, ok, value, unit, detail = "") => {
  const l = { name, ok: !!ok, value: typeof value === "number" ? Math.round(value * 1000) / 1000 : value, unit, detail };
  lines.push(l);
  console.log("MEASURE " + JSON.stringify(l));
  if (!ok) okAll = false;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => M("measure: page error", false, String(e).slice(0, 80), "error", "no page errors expected"));
  const cases = [
    { name: "quiet 200%", file: QUIET, gain: 200 },
    { name: "loud 200%", file: LOUD, gain: 200 },
    { name: "loud 300%", file: LOUD, gain: 300 },
  ];
  await page.goto(BASE + "/", { waitUntil: "load", timeout: 60000 });
  await page.locator('[data-capability="boost-file"]').waitFor({ state: "visible", timeout: 20000 });
  for (const c of cases) {
    const tag = c.name.replace(/\s+/g, "-");
    await page.setInputFiles('[data-tool-input="source"]', c.file);
    await page.waitForFunction(() => {
      const b = document.querySelector("[data-tool-primary]");
      return !!b && !b.getAttribute("aria-disabled") && /Download MP3/.test(b.textContent || "");
    }, null, { timeout: 60000 });
    await page.locator('[data-tool-input="gain"]').evaluate((el, v) => {
      el.value = String(v);
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, c.gain);
    const shown = (((await page.locator(".gain-num").textContent()) || "")).trim();
    M(`${c.name}: gain readout`, shown === String(c.gain), shown, "pct", `fader set to ${c.gain}`);

    const mp3File = path.join(FIX, `m-${tag}.mp3`);
    const [d1] = await Promise.all([page.waitForEvent("download", { timeout: 180000 }), page.locator("[data-tool-primary]").click()]);
    await d1.saveAs(mp3File);
    const wavFile = path.join(FIX, `m-${tag}.wav`);
    const [d2] = await Promise.all([page.waitForEvent("download", { timeout: 120000 }), page.locator('button:has-text("Download WAV")').click()]);
    await d2.saveAs(wavFile);

    const inW = wavParse(c.file);
    const outW = wavParse(wavFile);
    M(`${c.name}: wav duration`, !!outW && Math.abs(outW.dur - SECONDS) < 0.4, outW ? outW.dur : -1, "s", `input ${SECONDS}s ±0.4`);
    M(`${c.name}: wav peak under 0 dBFS (limiter)`, !!outW && outW.peak <= 0.985, outW ? dB(outW.peak) : 0, "dBFS", "bound ≤ -0.13 dBFS; hard clipping would rail at 0");
    M(`${c.name}: wav peak audible`, !!outW && outW.peak >= 0.05, outW ? dB(outW.peak) : -999, "dBFS", "the boost must come out louder than silence");
    const gDb = outW && inW ? dB(outW.rms / inW.rms) : -999;
    if (c.gain === 200 && c.file === QUIET) {
      M(`${c.name}: rms gain matches the fader`, gDb >= 4.5 && gDb <= 7.5, gDb, "dB", "requested 20·log10(2) = 6.0 dB; limiter transparent at this level");
    } else {
      M(`${c.name}: rms in sane range`, !!outW && outW.rms >= 0.03 && outW.rms <= 0.9, outW ? outW.rms : 0, "lin", "compressor+limiter may pull RMS down; must stay audible");
    }
    const b = fs.readFileSync(mp3File);
    const magic = (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
    M(`${c.name}: mp3 type`, magic, magic ? "MPEG/ID3" : "unknown", "magic", "first bytes");
    const d = mp3Duration(mp3File);
    M(`${c.name}: mp3 duration`, d !== null && Math.abs(d - SECONDS) < 1.5, d ?? -1, "s", `frame walk vs ${SECONDS}s ±1.5`);
  }
  await ctx.close();
  await browser.close();
  process.exit(okAll ? 0 : 1);
})().catch((e) => {
  console.error(String(e));
  process.exit(1);
});
