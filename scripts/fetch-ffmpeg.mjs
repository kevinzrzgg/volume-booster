// Downloads the ffmpeg.wasm core (0.12.6, single-threaded) into dist/ffmpeg/
// at postbuild, so the video export loads it from the site's own origin and
// the ~31 MB runtime never enters the source tree. Pinned by sha256.
// Cloudflare serves one static file of at most 25 MiB, so the core.wasm is
// written as numbered parts (24 MiB each) plus a manifest; the loader joins
// them before handing one blob URL to the engine.
import { createHash } from "node:crypto";
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CORE = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";
const FILES = [
  {
    url: `${CORE}/ffmpeg-core.js`,
    out: "ffmpeg-core.js",
    sha256: "a34873964b0f62aec516bac75e3aa9086ec3535d4d07f0269aa94ea748b6cb71",
  },
  {
    url: `${CORE}/ffmpeg-core.wasm`,
    out: "ffmpeg-core.wasm",
    sha256: "2390efa7fb66e7e42dbae15427571a5ffc96b829480904c30f471f0a78967f61",
  },
];

const dir = join(process.cwd(), "dist", "ffmpeg");
await mkdir(dir, { recursive: true });

// Drop any part files (and any old monolithic wasm) from an earlier run so
// stale chunks never ship.
for (const name of await readdir(dir)) {
  if (/\.part-\d+$/.test(name) || name.endsWith(".parts.json") || name === "ffmpeg-core.wasm") {
    await unlink(join(dir, name));
  }
}

const partBytes = async (bytes, out, sha256) => {
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== sha256) throw new Error(`${out}: sha256 ${sha} != pinned ${sha256}`);
  const limit = 24 * 1024 * 1024; // under Cloudflare's 25 MiB per static file
  const count = Math.ceil(bytes.length / limit);
  if (count === 1) {
    await writeFile(join(dir, out), bytes);
    console.log(`ffmpeg core: ${out} ${(bytes.length / 1048576).toFixed(1)} MB verified`);
    return;
  }
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const name = `${out}.part-${String(i).padStart(2, "0")}`;
    await writeFile(join(dir, name), bytes.subarray(i * limit, (i + 1) * limit));
    parts.push(name);
  }
  await writeFile(
    join(dir, `${out}.parts.json`),
    JSON.stringify({ parts, bytes: bytes.length, sha256 }, null, 2),
  );
  console.log(`ffmpeg core: ${out} ${(bytes.length / 1048576).toFixed(1)} MB verified, ${count} parts`);
};

for (const file of FILES) {
  const res = await fetch(file.url);
  if (!res.ok) throw new Error(`${file.url} -> HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  await partBytes(bytes, file.out, file.sha256);
}
