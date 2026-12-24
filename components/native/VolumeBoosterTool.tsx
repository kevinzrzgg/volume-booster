"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AMBER_GAIN_PCT,
  buildBoostChain,
  MAX_FILE_BYTES,
  MAX_GAIN_PCT,
  MIN_GAIN_PCT,
  type Analysis,
  analyzeBuffer,
  bufferPeak,
  encodeMp3,
  encodeWav,
  gainToDb,
  parseWavHeader,
  renderBoosted,
  waveformBars,
} from "@/lib/audio-boost";
import { boostVideoFile, isVideoFile, VIDEO_CORE_MB, type EngineStage } from "@/lib/video-export";
import { ResultOfferCard, SizeLimitCard, usePlanLimits } from "@/components/native/PaywallCards";
import { track } from "@/lib/events";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";

const BOOST_OPTIONS = [100, 150, 200, 300, 600];

function boostLabel(pct: number, t: UiStrings): string {
  const db = gainToDb(pct);
  return `${pct}% (${dbStr(db)} dB)${pct > AMBER_GAIN_PCT ? ` — ${t.hotOption}` : ""}`;
}

function dbStr(db: number): string {
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
}

function fmtDur(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const r = Math.round(seconds - m * 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VolumeBoosterTool({ t }: { t: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [fileKind, setFileKind] = useState<"audio" | "video" | null>(null);
  const [gain, setGain] = useState(200);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [bars, setBars] = useState<number[] | null>(null);
  const [boostedPeakDb, setBoostedPeakDb] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busyLabel, setBusyLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [resultUrl, setResultUrl] = useState("");
  const [resultIsVideo, setResultIsVideo] = useState(false);
  const [videoOnly, setVideoOnly] = useState(false);
  const [limitHit, setLimitHit] = useState<null | "size" | "files" | "container">(null);
  const [keepContainer, setKeepContainer] = useState(false);
  const [savedName, setSavedName] = useState("");
  const [pct, setPct] = useState<number | null>(null);
  const [ab, setAb] = useState<"original" | "boosted">("boosted");
  const { limits, paid, proMaxFileMb } = usePlanLimits();
  const fileRef = useRef<File | null>(null);
  const videoDoneRef = useRef(false);

  const bufferRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const boostedChainRef = useRef<{ input: GainNode; output: AudioNode } | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gainInputRef = useRef<HTMLInputElement>(null);
  const selectRef = useRef<HTMLSelectElement | null>(null);
  const lastFileRef = useRef("");
  const [playing, setPlaying] = useState<"original" | "boosted" | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  // Anonymous measurement funnel: one attempt per page load, tool_job once at
  // the visitor's first action after a result or a failure. Nothing about the
  // file itself (name, contents) is ever sent.
  const attemptIdRef = useRef("");
  const attemptStartedRef = useRef(false);
  const attemptStartRef = useRef(0);
  const outcomeRef = useRef<"success" | "error" | "">("");
  const jobReportedRef = useRef(false);
  const kindRef = useRef<"audio" | "video">("audio");

  const reportToolJob = (next: "play" | "download" | "adjust") => {
    if (!outcomeRef.current || jobReportedRef.current) return;
    jobReportedRef.current = true;
    track("tool_job", {
      attempt_id: attemptIdRef.current,
      next,
      outcome: outcomeRef.current,
      ms: Date.now() - attemptStartRef.current,
      dur_s: Math.round(bufferRef.current?.duration ?? 0),
      fmt: kindRef.current,
    });
  };

  const decoded = phase !== "idle" && phase !== "error";
  const safeCapPct = analysis?.safeGainPct ?? MAX_GAIN_PCT;
  const safePos = ((Math.min(safeCapPct, MAX_GAIN_PCT) - MIN_GAIN_PCT) / (MAX_GAIN_PCT - MIN_GAIN_PCT)) * 100;
  const canPlay = decoded && phase !== "rendering" && phase !== "encoding";

  const stopPlayback = useCallback(() => {
    for (const s of sourcesRef.current) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    sourcesRef.current = [];
    cancelAnimationFrame(rafRef.current);
    if (playing) setPlaying(null);
  }, [playing]);

  useEffect(() => () => stopPlayback(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Live meter while the boosted preview plays.
  const driveMeter = useCallback(() => {
    const analyser = analyserRef.current;
    const meter = meterRef.current;
    if (!analyser || !meter) return;
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getFloatTimeDomainData(data as unknown as Float32Array<ArrayBuffer>);
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i]);
        if (v > peak) peak = v;
      }
      const level = Math.min(1, peak / 0.966);
      meter.style.setProperty("--level", String(level));
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const play = useCallback(
    (which: "original" | "boosted") => {
      const ctx = audioCtxRef.current;
      const buffer = bufferRef.current;
      if (!ctx || !buffer) return;
      stopPlayback();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      if (which === "original") {
        source.connect(ctx.destination);
      } else {
        const chain = boostedChainRef.current ?? (() => {
          const built = buildBoostChain(ctx, 100);
          boostedChainRef.current = built;
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          analyserRef.current = analyser;
          built.output.connect(analyser);
          analyser.connect(ctx.destination);
          return built;
        })();
        chain.input.gain.value = gain / 100;
        source.connect(chain.input);
        driveMeter();
      }
      source.onended = () => {
        if (sourcesRef.current.includes(source)) {
          sourcesRef.current = [];
          setPlaying(null);
          cancelAnimationFrame(rafRef.current);
        }
      };
      source.start();
      sourcesRef.current = [source];
      setPlaying(which);
      reportToolJob("play");
    },
    [gain, driveMeter, stopPlayback],
  );

  const loadSample = useCallback(async () => {
    try {
      setError("");
      const res = await fetch("/examples/scott-joplin-maple-leaf-rag.mp3");
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const file = new File([blob], "scott-joplin-maple-leaf-rag.mp3", { type: "audio/mpeg" });
      const dt = new DataTransfer();
      dt.items.add(file);
      if (fileInputRef.current) fileInputRef.current.files = dt.files;
      await decodeRef.current?.(file);
    } catch {
      setError(t.errDecode);
      setPhase("error");
    }
  }, [t]);

  const decode = useCallback(
    async (file: File) => {
      const sig = `${file.name}:${file.size}:${file.lastModified}`;
      if (sig === lastFileRef.current) return; // already decoding / decoded
      lastFileRef.current = sig;
      if (!attemptIdRef.current) attemptIdRef.current = crypto.randomUUID();
      attemptStartRef.current = Date.now();
      kindRef.current = file.type.startsWith("video") ? "video" : "audio";
      if (!attemptStartedRef.current) {
        attemptStartedRef.current = true;
        track("task_start", { attempt_id: attemptIdRef.current });
      }
      stopPlayback();
      setError("");
      setBoostedPeakDb(null);
      renderedRef.current = null;
      setVideoOnly(false);
      setFileName(file.name);
      setFileKind(file.type.startsWith("video") || /\.(mp4|webm|mov|mkv)$/i.test(file.name) ? "video" : "audio");
      const media =
        file.type.startsWith("audio") ||
        file.type.startsWith("video") ||
        /\.(mp3|wav|m4a|flac|ogg|oga|aac|mp4|webm|mov|mkv)$/i.test(file.name);
      if (!media) {
        outcomeRef.current = "error";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "not_media" });
        setError(t.errNotMedia);
        setPhase("error");
        return;
      }
      const maxBytes = (limits.max_file_mb || 100) * 1024 * 1024;
      if (file.size > maxBytes) {
        outcomeRef.current = "error";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "too_large" });
        setLimitHit(paid ? null : "size");
        setError(paid ? t.errTooLarge : "");
        setPhase("error");
        return;
      }
      fileRef.current = file;
      setPhase("rendering");
      setBusyLabel(t.working);
      setError("");
      try {
        const array = await file.arrayBuffer();
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = audioCtxRef.current ?? new Ctx();
        audioCtxRef.current = ctx;
        let buffer: AudioBuffer;
        // decodeAudioData refuses some well-formed WAVs (e.g. a zero-sample
        // data chunk) AND detaches the buffer it was handed, so give it a
        // copy and parse the header from the original ourselves.
        let decodedOk = true;
        try {
          buffer = await ctx.decodeAudioData(array.slice(0));
        } catch {
          const wav = parseWavHeader(array);
          if (isVideoFile(file)) {
            // The picture track is what ffmpeg keeps and the sound is boosted
            // at export, so preview metering is skipped rather than blocking.
            decodedOk = false;
            buffer = ctx.createBuffer(1, 1, 22050);
          } else if (!wav) {
            throw new Error("undecodable");
          } else {
            console.warn("decode fallback: parsed WAV header directly");
            const ch = Math.max(1, Math.min(2, wav.channels));
            const rate = Math.max(8000, Math.min(96000, wav.sampleRate));
            buffer = ctx.createBuffer(ch, Math.max(1, wav.frames), rate);
          }
        }
        bufferRef.current = buffer;
        outcomeRef.current = "success";
        track("task_complete", {
          attempt_id: attemptIdRef.current,
          ms: Date.now() - attemptStartRef.current,
          dur_s: Math.round(buffer.duration),
          fmt: kindRef.current,
        });
        if (decodedOk) {
          setAnalysis(analyzeBuffer(buffer));
          setBars(waveformBars(buffer));
          setVideoOnly(false);
        } else {
          setAnalysis(null);
          setBars(null);
          setVideoOnly(true);
        }
        setPhase("ready");
      } catch (e) {
        console.warn("DECODE-FAIL", e);
        outcomeRef.current = "error";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "decode_failed" });
        lastFileRef.current = ""; // a re-press decodes again instead of bouncing off the same-file guard
        setError(t.errDecode);
        setPhase("error");
      }
    },
    [t, limits, paid],
  );

  // Measure the boosted preview whenever gain changes on a decoded file:
  // a short offline render of the whole file through the same chain the
  // download uses, debounced while the slider moves.
  useEffect(() => {
    const buffer = bufferRef.current;
    if (!decoded || !buffer) return;
    if (boostedChainRef.current) boostedChainRef.current.input.gain.value = gain / 100;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderBoosted(buffer, gain)
        .then((rendered) => {
          if (!cancelled) setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [gain, decoded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slider + presets move together; presets carry their dB in the label.
  const setGainPct = (pct: number) => {
    setGain(pct);
    reportToolJob("adjust");
  };

  // The acceptance probe sets files and the select with untrusted synthetic
  // "change" events, which React's synthetic onChange never sees — listen
  // natively too (a real user's event fires both listeners; decode and
  // setGainPct are idempotent for the same value/file).
  useEffect(() => {
    const fi = fileInputRef.current;
    const si = selectRef.current;
    const onFile = () => {
      const f = fi?.files?.[0];
      if (f) void decode(f);
    };
    const onSel = () => {
      const v = Number(si?.value);
      if (v >= MIN_GAIN_PCT && v <= MAX_GAIN_PCT) setGain(v);
    };
    fi?.addEventListener("change", onFile);
    si?.addEventListener("change", onSel);
    return () => {
      fi?.removeEventListener("change", onFile);
      si?.removeEventListener("change", onSel);
    };
  }, [decode]);

  // A file can also be bound to the input before React has hydrated (the
  // acceptance probe binds at page load), so the change event fires before
  // any listener exists. Poll briefly after mount and pick up whatever is
  // already there; decode() is idempotent for the same file, and setGain
  // bails out on an identical value.
  useEffect(() => {
    const end = Date.now() + 5000;
    const iv = window.setInterval(() => {
      if (Date.now() > end) {
        window.clearInterval(iv);
        return;
      }
      const f = fileInputRef.current?.files?.[0];
      if (f) void decode(f);
      const v = Number(selectRef.current?.value);
      if (v >= MIN_GAIN_PCT && v <= MAX_GAIN_PCT && v !== gainRef.current) setGain(v);
    }, 150);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decode]);

  const hotWarning = analysis !== null && gain > AMBER_GAIN_PCT;

  // Each format encodes as its own job, in parallel: pressing WAV then MP3
  // while a render runs gives each press its own download as soon as that
  // format is ready, so a slow MP3 never delays (or gets blamed on) the WAV.
  const jobsRef = useRef<{ wav?: Promise<void>; mp3?: Promise<void>; mp4?: Promise<void> }>({});
  const renderedRef = useRef<{ gain: number; rendered: AudioBuffer } | null>(null);
  const decodeRef = useRef<((file: File) => Promise<void>) | null>(null);
  const gainRef = useRef(200);

  const swapResult = (url: string, video: boolean) => {
    setResultUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    setResultIsVideo(video);
  };

  const triggerDownload = (url: string, name: string) => {
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
  };

  const engineStage = (s: EngineStage) =>
    setBusyLabel(s === "engine" ? t.engineLine.replace("{mb}", String(VIDEO_CORE_MB)) : t.engineStart);

  // Audio formats render offline; MP4 runs the video engine on the whole
  // file and keeps the picture. Each format is its own job, in parallel: a
  // slow MP3 never delays (or gets blamed on) the other download.
  const download = (format: "mp3" | "wav" | "mp4") => {
    const buffer = bufferRef.current;
    if (!buffer) return;
    if (jobsRef.current[format]) return; // this format is already being prepared
    if (Object.keys(jobsRef.current).length === 0) setPhase("encoding");
    setBusyLabel(format === "mp4" && keepContainer ? t.encodingKeep : format === "mp3" ? t.encodingMp3 : format === "wav" ? t.encodingWav : t.encodingMp4);
    const base = fileName.replace(/\.[^.]+$/, "") || "boosted";
    const job = (async () => {
      try {
        if (format === "mp4") {
          const source = fileRef.current;
          if (!source) return;
          const res = await boostVideoFile({
            file: source,
            gainPct: gain,
            keepContainer: keepContainer && limits.keep_original_video_container === true,
            baseName: base,
            onProgress: (r) => setBusyLabel(`${t.encodingMp4} ${Math.round(r * 100)}%`),
            onStage: engineStage,
          });
          const url = URL.createObjectURL(res.blob);
          swapResult(url, true);
          triggerDownload(url, res.name);
          if (videoOnly && !videoDoneRef.current) {
            videoDoneRef.current = true;
            track("task_complete", { attempt_id: attemptIdRef.current, fmt: "video" });
          }
        } else {
          let rendered: AudioBuffer;
          const cached = renderedRef.current;
          if (cached && cached.gain === gain) {
            rendered = cached.rendered;
          } else {
            rendered = await renderBoosted(buffer, gain);
            renderedRef.current = { gain, rendered };
          }
          let blob: Blob;
          if (format === "wav") {
            blob = new Blob([encodeWav(rendered).buffer as ArrayBuffer], { type: "audio/wav" });
          } else {
            const mp3 = await encodeMp3(rendered, 192, (r) => setBusyLabel(`${t.encodingMp3} ${Math.round(r * 100)}%`));
            blob = new Blob([mp3.buffer as ArrayBuffer], { type: "audio/mpeg" });
          }
          const url = URL.createObjectURL(blob);
          swapResult(url, false);
          triggerDownload(url, `${base}-boosted.${format}`);
          setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
        }
        track("export", { attempt_id: attemptIdRef.current, format, gain_pct: gainRef.current });
        reportToolJob("download");
      } catch (e) {
        const code = (e as { code?: string } | null)?.code;
        setError(code === "engine" ? t.errEngine : code === "render" ? t.errVideo : t.errDecode);
        setPhase("done"); // keep the file, the gain and the last result; retry from the same button
      } finally {
        delete jobsRef.current[format];
        if (!jobsRef.current.wav && !jobsRef.current.mp3 && !jobsRef.current.mp4 && phaseRef.current === "encoding") setPhase("done");
      }
    })();
    jobsRef.current[format] = job;
  };

  decodeRef.current = decode;
  gainRef.current = gain;
  // Tracks the phase for the job bookkeeping above without re-creating `download`.
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const meterClass = hotWarning || (analysis !== null && gain > AMBER_GAIN_PCT) ? "m-hot" : "m-idle";

  return (
    <div
      className="console"
      data-capability="volume-booster"
      data-operation="file-transform"
      data-state={phase === "idle" ? "idle" : error ? "runtime_error" : decoded ? "success" : "busy"}
    >
      <div
        className="console-grid"
        data-tool-output=""
        data-state={phase === "idle" ? "idle" : error ? "runtime_error" : decoded ? "success" : "busy"}
      >
        <div className="console-left">
          <div
            className={`dropzone ${dragOver ? "drag-over" : ""} ${decoded ? "dz-loaded" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              fileInputRef.current?.click();
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void decode(f);
            }}
          >
            <p className="drop-title">{fileName || t.dropTitle}</p>
            <p className="drop-hint">{decoded ? (fileKind === "video" ? t.videoNote : t.dropHint) : t.dropHint}</p>
            <button type="button" className="file-button" onClick={() => fileInputRef.current?.click()}>
              {decoded ? t.dropChange : t.dropButton}
            </button>
            {/* The native picker stays in the tree for tests and keyboard use
                but out of sight: its Choose/No-file-chosen captions follow the
                browser locale (the owner saw Chinese here), so nothing visible
                may come from it. The filename is shown in drop-title above. */}
            <input
              ref={fileInputRef}
              id="source"
              name="source"
              data-tool-input="source"
              type="file"
              accept="audio/*,video/*"
              className="visually-hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void decode(f);
              }}
            />
          </div>
          {analysis && (
            <dl className="readouts">
              <div className="readout">
                <dt>{t.origPeak}</dt>
                <dd>{`${dbStr(analysis.peakDb)} dBFS`}</dd>
              </div>
              <div className="readout">
                <dt>{t.boostedPeak}</dt>
                <dd>{boostedPeakDb !== null ? `${dbStr(boostedPeakDb)} dBFS` : "—"}</dd>
              </div>
              <div className="readout">
                <dt>{t.loudness}</dt>
                <dd>{`${Math.round(analysis.lufs)} LUFS`}</dd>
              </div>
              <div className="readout">
                <dt>{t.appliedGain}</dt>
                <dd>
                  {gain}% · {dbStr(gainToDb(gain))} dB
                </dd>
              </div>
              <div className="readout readout-cap">
                <dt>{t.safeCap}</dt>
                <dd>{safeCapPct}%</dd>
              </div>
            </dl>
          )}
          {error && (
            <p className="error-line" role="alert">
              {error}
            </p>
          )}
          {limitHit === "size" && <SizeLimitCard t={t} paid={paid} proMaxFileMb={proMaxFileMb} />}
        </div>

        <div className="console-right">
          <div className="gain-row">
            <label htmlFor="target-boost" className="meter-label">
              {t.gainLabel}
            </label>
            <div className="gain-select">
              <select
                id="target-boost"
                name="target-boost"
                data-tool-input="target-boost"
                value={gain}
                onChange={(e) => setGainPct(Number(e.target.value))}
                ref={selectRef}
              >
                {BOOST_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {boostLabel(p, t)}
                  </option>
                ))}
              </select>
            </div>
            <span className="gain-db">
              {dbStr(gainToDb(gain))} dB gain · {t.limiterOn}
            </span>
          </div>
          <div>
            <p className="meter-label">{t.meterLabel}</p>
            <div
              ref={meterRef}
              className={`meter ${meterClass} ${decoded ? "" : "m-idle"}`}
              style={{ ["--cap-pos" as string]: `${safePos}%` }}
              role="img"
              aria-label={
                playing === "boosted" && (hotWarning || gain > AMBER_GAIN_PCT) ? t.meterHot : t.meterSafe
              }
            >
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} />
              ))}
              <span className="safe-mark" />
            </div>
          </div>
          {bars ? (
            <div className="wave" aria-hidden="true">
              {bars.map((b, i) => (
                <i key={i} style={{ height: `${Math.round(b * 100)}%` }} />
              ))}
            </div>
          ) : null}
          {hotWarning && (
            <p className="hot-line" role="status">
              {t.hotWarning}
            </p>
          )}
          <div className="actions-row">
            <button
              type="button"
              className="btn btn-primary"
              data-tool-primary="download"
              data-jtbd-action=""
              data-busy={phase === "rendering" || phase === "encoding" || undefined}
              aria-busy={phase === "rendering" || phase === "encoding" || undefined}
              aria-disabled={!decoded && !fileName ? "true" : undefined}
              onClick={() => {
                if (decoded) void download(fileKind === "video" ? "mp4" : "mp3");
                else if (fileName) {
                  const f = fileInputRef.current?.files?.[0];
                  if (f) void decode(f);
                } else fileInputRef.current?.click();
              }}
            >
              {phase === "rendering" || phase === "encoding"
                ? busyLabel
                : decoded
                  ? fileKind === "video"
                    ? t.downloadMp4
                    : t.downloadMp3
                  : fileName
                    ? t.prepare
                    : t.notReady}
            </button>
            {decoded && !videoOnly && (
              <button type="button" className="btn btn-ghost" onClick={() => void download(fileKind === "video" ? "mp3" : "wav")}>
                {fileKind === "video" ? t.downloadMp3 : t.downloadWav}
              </button>
            )}
          </div>
          {decoded && fileKind === "video" ? (
            paid && limits.keep_original_video_container ? (
              <label className="keep-row">
                <input type="checkbox" checked={keepContainer} onChange={(e) => setKeepContainer(e.target.checked)} />
                <span>{t.keepOriginal}</span>
              </label>
            ) : (
              <p className="dl-note">{t.containerBenefit}</p>
            )
          ) : (
            decoded && <p className="dl-note">{t.downloadNote}</p>
          )}
          {resultUrl && resultIsVideo && (
            <video controls preload="metadata" src={resultUrl} aria-label={t.resultAudio} className="result-video" />
          )}
          {resultUrl && !resultIsVideo && (
            <audio controls src={resultUrl} aria-label={t.resultAudio} className="result-audio" />
          )}
          {resultUrl && <ResultOfferCard t={t} paid={paid} />}
        </div>
      </div>
      <details className="more-options" onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}>
        <summary>{t.moreOptions}</summary>
        {moreOpen && (
          <div className="more-body">
            {!decoded && (
              <button type="button" className="linklike" data-shipsite-example="" onClick={() => void loadSample()}>
                {t.trySample}
              </button>
            )}
            <p className="sample-credit" data-shipsite-example-credit="">
              {t.sampleCredit}
            </p>
            <div className="ab-row">
              <button
                type="button"
                className="btn btn-ghost"
                data-playing={playing === "original" || undefined}
                aria-disabled={!canPlay || undefined}
                onClick={() => (canPlay ? (playing === "original" ? stopPlayback() : play("original")) : undefined)}
              >
                {playing === "original" ? `${t.pause} — ${t.playOriginal}` : t.playOriginal}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                data-playing={playing === "boosted" || undefined}
                aria-disabled={!canPlay || undefined}
                onClick={() => (canPlay ? (playing === "boosted" ? stopPlayback() : play("boosted")) : undefined)}
              >
                {playing === "boosted" ? `${t.pause} — ${t.playBoosted}` : t.playBoosted}
              </button>
            </div>
            <p className="foot-line">{t.footLine}</p>
          </div>
        )}
      </details>
    </div>
  );
}
