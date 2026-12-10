// Generates additional promo/source assets for the site's image pool
// (asset-pool finding: the pool was too shallow for future promo work).
// Each design follows the site palette (dark green panels, lime accents)
// and is rastered with sharp to public/images/*.png.
import sharp from "sharp";

const bg = "#101713";
const panel = "#1a231d";
const stroke = "#6f7d72";
const lime = "#b8f04d";
const text = "#f2f5f0";

function frame(inner, w = 1200, h = 630) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bg}"/>
  ${inner}
</svg>`;
}

function wave(cx, cy, amp, freq, color, phase = 0, w = 1200) {
  let d = `M 0 ${cy}`;
  for (let x = 0; x <= w; x += 8) {
    const y = cy + Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp;
    d += ` L ${x} ${y.toFixed(1)}`;
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
}

const images = {
  "promo-wave-hero": frame(`
  <rect x="60" y="60" width="1080" height="510" rx="24" fill="${panel}" stroke="${stroke}"/>
  ${wave(0, 315, 120, 6, lime)}
  ${wave(0, 315, 80, 6, "#7fb069", 1.2)}
  <text x="90" y="150" fill="${text}" font-family="Arial, sans-serif" font-size="56" font-weight="700">Louder, without the clipping</text>
  <text x="90" y="200" fill="${stroke}" font-family="Arial, sans-serif" font-size="26">Boost any audio or video file — right in the browser</text>`),

  "promo-gain-presets": frame(`
  <rect x="60" y="60" width="1080" height="510" rx="24" fill="${panel}" stroke="${stroke}"/>
  <text x="90" y="140" fill="${text}" font-family="Arial, sans-serif" font-size="44" font-weight="700">Gain presets</text>
  ${["100%", "150%", "200%", "300%", "600%"].map((label, i) => {
    const x = 90 + i * 210;
    const bar = [40, 90, 140, 200, 300][i];
    return `<rect x="${x}" y="${380 - bar}" width="120" height="${bar}" rx="8" fill="${i > 2 ? "#e2a33d" : lime}"/>
  <text x="${x + 6}" y="420" fill="${text}" font-family="Arial, sans-serif" font-size="26" font-weight="600">${label}</text>`;
  }).join("")}`),

  "promo-before-after": frame(`
  <rect x="60" y="60" width="1080" height="510" rx="24" fill="${panel}" stroke="${stroke}"/>
  <line x1="600" y1="100" x2="600" y2="530" stroke="${stroke}" stroke-dasharray="8 8"/>
  <text x="100" y="140" fill="${stroke}" font-family="Arial, sans-serif" font-size="28">BEFORE · −18 dB</text>
  <text x="640" y="140" fill="${lime}" font-family="Arial, sans-serif" font-size="28">AFTER · +9.5 dB</text>
  ${wave(0, 340, 40, 7, stroke, 0, 520)}
  ${wave(0, 340, 110, 7, lime, 0, 520)}`),

  "promo-limiter-card": frame(`
  <rect x="120" y="80" width="960" height="470" rx="28" fill="${panel}" stroke="${stroke}"/>
  <rect x="180" y="160" width="840" height="40" rx="20" fill="#0d1310"/>
  <rect x="180" y="160" width="620" height="40" rx="20" fill="${lime}"/>
  <rect x="800" y="160" width="220" height="40" rx="20" fill="#e2a33d"/>
  <line x1="800" y1="140" x2="800" y2="220" stroke="#e2a33d" stroke-width="4"/>
  <text x="180" y="300" fill="${text}" font-family="Arial, sans-serif" font-size="40" font-weight="700">Peak-safe limiting, on by default</text>
  <text x="180" y="350" fill="${stroke}" font-family="Arial, sans-serif" font-size="24">The meter turns amber before the boosted peak breaks up</text>`),
};

await sharp(Buffer.from(images["promo-wave-hero"])).png().toFile("public/images/promo-wave-hero.png");
await sharp(Buffer.from(images["promo-gain-presets"])).png().toFile("public/images/promo-gain-presets.png");
await sharp(Buffer.from(images["promo-before-after"])).png().toFile("public/images/promo-before-after.png");
await sharp(Buffer.from(images["promo-limiter-card"])).png().toFile("public/images/promo-limiter-card.png");
console.log("wrote 4 promo assets");
