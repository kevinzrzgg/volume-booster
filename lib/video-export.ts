"use client";

// Video export with ffmpeg.wasm: the video track is copied untouched, only the
// audio track is re-encoded with the boost applied. The ~31 MB engine core is
// fetched once, from the site's own origin, the first time a visitor exports a
// video — never before they start (and never into the source tree: the
// postbuild step puts it in dist/ffmpeg/).
// The FFmpeg class itself loads as a classic script from the same origin (the
// ESM package's import.meta Worker URL breaks static bundlers); its 814 worker
// chunk sits beside it in public/ffmpeg/.
type FFmpegLike = {
  load(opts: { coreURL: string; wasmURL: string }): Promise<boolean>;
  writeFile(name: string, data: Uint8Array): Promise<boolean>;
  readFile(name: string): Promise<Uint8Array | string>;
  deleteFile(name: string): Promise<boolean>;
  exec(args: string[]): Promise<number>;
  on(event: "progress", cb: (e: { progress: number }) => void): void;
  off(event: "progress", cb: (e: { progress: number }) => void): void;
};

let engineScript: Promise<void> | null = null;

function loadEngineScript(): Promise<void> {
  if (!engineScript) {
    engineScript = new Promise((resolve, reject) => {
      const el = document.createElement("script");
      el.src = "/ffmpeg/ffmpeg.js";
      el.onload = () => resolve();
      el.onerror = () => {
        engineScript = null;
        reject(fail("engine", "The video engine script could not be loaded."));
      };
      document.head.appendChild(el);
    });
  }
  return engineScript;
}

const CORE_JS = "/ffmpeg/ffmpeg-core.js";
/** Size notice shown before the first video export starts. */
export const VIDEO_CORE_MB = 31;

export const VIDEO_EXTS = ["mp4", "m4v", "mov", "mkv", "avi", "webm"];
export const AUDIO_EXTS = ["mp3", "wav", "m4a", "aac", "flac", "ogg", "oga", "opus", "aif", "aiff"];
export const ACCEPT_ATTR = [...AUDIO_EXTS, ...VIDEO_EXTS].map((e) => `.${e}`).join(",");

export function extOf(name: string): string {
  return (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
}

export function isVideoFile(file: { name: string; type?: string }): boolean {
  if (file.type?.startsWith("video/")) return true;
  return VIDEO_EXTS.includes(extOf(file.name));
}

export function isAcceptedFile(file: { name: string; type?: string }): boolean {
  const ext = extOf(file.name);
  return AUDIO_EXTS.includes(ext) || VIDEO_EXTS.includes(ext);
}

const OUT_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  webm: "video/webm",
};

let engine: FFmpegLike | null = null;
let loading: Promise<FFmpegLike> | null = null;

async function blobURL(url: string, mime: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The video engine files are missing (${res.status}). Reload the page and try again.`);
  const bytes = await res.arrayBuffer();
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

/** Which wait-stage the engine is in; the tool phrases it in its own language. */
export type EngineStage = "engine" | "starting";

const fail = (code: "engine" | "render", message: string): Error => Object.assign(new Error(message), { code });

/** The ~31 MB core.wasm ships split under Cloudflare's per-static-file limit;
 * fetch the parts, join them, and hand one blob URL to the engine. */
async function wasmFromParts(): Promise<string> {
  const manifestRes = await fetch("/ffmpeg/ffmpeg-core.wasm.parts.json");
  if (!manifestRes.ok) throw new Error("The video engine manifest is missing.");
  const manifest = (await manifestRes.json()) as { parts: string[] };
  const chunks: Uint8Array[] = [];
  for (const name of manifest.parts) {
    const res = await fetch(`/ffmpeg/${name}`);
    if (!res.ok) throw new Error(`The video engine part ${name} could not be loaded.`);
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const wasm = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    wasm.set(chunk, offset);
    offset += chunk.length;
  }
  return URL.createObjectURL(new Blob([wasm.buffer as ArrayBuffer], { type: "application/wasm" }));
}

/** Loads the engine once; `onStage` reports the download so the wait is visible. */
export function loadVideoEngine(onStage?: (stage: EngineStage) => void): Promise<FFmpegLike> {
  if (engine) return Promise.resolve(engine);
  if (!loading) {
    loading = (async () => {
      await loadEngineScript();
      const Ctor = (window as unknown as { FFmpegWASM?: { FFmpeg?: new () => FFmpegLike } }).FFmpegWASM?.FFmpeg;
      if (!Ctor) throw fail("engine", "The video engine is unavailable in this browser.");
      const inst = new Ctor();
      onStage?.("engine");
      let coreURL = "";
      let wasmURL = "";
      try {
        [coreURL, wasmURL] = await Promise.all([
          blobURL(CORE_JS, "text/javascript"),
          wasmFromParts(),
        ]);
      } catch {
        throw fail("engine", "The video engine files could not be loaded.");
      }
      onStage?.("starting");
      try {
        await inst.load({ coreURL, wasmURL });
      } catch {
        throw fail("engine", "The video engine could not be started.");
      }
      engine = inst;
      return inst;
    })();
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

/** The input's sound as 16-bit stereo WAV, for tools that need the samples of
 * a video file the browser cannot decode alone (loudness measuring). */
export async function extractAudioWav(file: File, onStage?: (stage: EngineStage) => void): Promise<ArrayBuffer> {
  const ff = await loadVideoEngine(onStage);
  const ext = extOf(file.name) || "mp4";
  const inName = `extract-in.${ext}`;
  await ff.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
  try {
    const code = await ff.exec(["-i", inName, "-vn", "-acodec", "pcm_s16le", "-ar", "44100", "-ac", "2", "extract-out.wav"]);
    if (code !== 0) throw fail("render", "The sound track could not be extracted.");
    const data = (await ff.readFile("extract-out.wav")) as Uint8Array;
    return data.slice().buffer as ArrayBuffer;
  } finally {
    void ff.deleteFile(inName).catch(() => undefined);
    void ff.deleteFile("extract-out.wav").catch(() => undefined);
  }
}

export type VideoExportResult = { blob: Blob; name: string };

export type VideoExportInput = {
  file: File;
  /** Boost as a percent, 100 = unchanged. */
  gainPct: number;
  /** Keep the input's container (Pro) instead of exporting MP4 (free). */
  keepContainer?: boolean;
  baseName?: string;
  onProgress?: (ratio: number) => void;
  onStage?: (stage: EngineStage) => void;
};

/**
 * Renders a boosted video: video stream copied, audio re-encoded with the gain
 * and a soft limiter. Export is always MP4 unless keepContainer asks for the
 * input's own MOV / MKV / AVI / WebM container.
 */
export async function boostVideoFile(input: VideoExportInput): Promise<VideoExportResult> {
  const ext = extOf(input.file.name) || "mp4";
  const outExt = input.keepContainer ? (VIDEO_EXTS.includes(ext) ? ext : "mp4") : "mp4";
  const ff = await loadVideoEngine(input.onStage);
  const inName = `in.${ext}`;
  const outName = `out.${outExt}`;
  const vol = (input.gainPct / 100).toFixed(5);
  const audioArgs = outExt === "webm" ? ["-c:a", "libopus", "-b:a", "160k"] : ["-c:a", "aac", "-b:a", "192k"];
  const common = ["-i", inName, "-c:v", "copy", "-ar", "48000", ...audioArgs];
  const tail = outExt === "mp4" || outExt === "mov" ? ["-movflags", "+faststart"] : [];

  await ff.writeFile(inName, new Uint8Array(await input.file.arrayBuffer()));
  const onProgress = ({ progress }: { progress: number }) => {
    input.onProgress?.(Math.max(0, Math.min(1, progress)));
  };
  ff.on("progress", onProgress);
  let code: number;
  try {
    // The soft limiter guards against clipping the same way the audio path does.
    code = await ff.exec([...common, "-af", `volume=${vol},alimiter=limit=0.97:level=0`, ...tail, outName]);
    if (code !== 0) {
      // Some builds ship without alimiter; export un-limited rather than fail.
      code = await ff.exec([...common, "-af", `volume=${vol}`, ...tail, outName]);
    }
  } finally {
    ff.off("progress", onProgress);
  }
  if (code !== 0) throw fail("render", "The video could not be rendered. Try exporting as MP4 instead.");
  const data = (await ff.readFile(outName)) as Uint8Array;
  void ff.deleteFile(inName).catch(() => undefined);
  void ff.deleteFile(outName).catch(() => undefined);
  const blob = new Blob([data as unknown as BlobPart], { type: OUT_MIME[outExt] ?? "application/octet-stream" });
  const baseName = input.baseName ?? (input.file.name.replace(/\.[^.]+$/, "") || "boosted");
  return { blob, name: `${baseName}-boosted.${outExt}` };
}
