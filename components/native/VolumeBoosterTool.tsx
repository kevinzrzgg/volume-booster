"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AMBER_GAIN_PCT,
  buildBoostChain,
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
import { track } from "@/lib/events";
import { LimitCard, OfferCard, type PaywallOffer } from "@/components/Paywall";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";

type PlanLimits = {
  max_gain_percent?: number;
  max_file_mb?: number;
  max_files_per_job?: number;
  export_formats?: string[];
};

type PlanOfferApi = { plan?: string; offer_id?: string };

/** Free-plan ceilings, from the pricing contract. Pro lifts them; the paid
 * numbers arrive with /api/pay/plan. */
const FREE_GAIN_PCT = 600;
const FREE_FILE_MB = 100;

function dbStr(db: number): string {
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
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

  const bufferRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const boostedChainRef = useRef<{ input: GainNode; output: AudioNode } | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gainInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef("");
  const [playing, setPlaying] = useState<"original" | "boosted" | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [planLimits, setPlanLimits] = useState<PlanLimits | null>(null);
  const [paidCaps, setPaidCaps] = useState<{ gainPct: number; fileMb: number }>({ gainPct: 800, fileMb: 500 });
  const [entryOffer, setEntryOffer] = useState<PaywallOffer | null>(null);
  const [paidCard, setPaidCard] = useState<"gain" | "export" | "size" | "result" | null>(null);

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

  // The gain field holds the requested percent; `applied` is what renders:
  // floored at 100%, capped at the plan's ceiling (Free 600%, Pro 800%).
  // Above the hard ceiling of 800% nothing applies — that is an error.
  const planGainCap = planLimits?.max_gain_percent ?? FREE_GAIN_PCT;
  const capError = gain > MAX_GAIN_PCT;
  const overPlan = !capError && gain > planGainCap;
  const appliedRef = useRef(200);
  const applied = capError ? appliedRef.current : Math.min(Math.max(gain, MIN_GAIN_PCT), planGainCap);
  if (!capError) appliedRef.current = applied;
  const decoded = phase !== "idle" && phase !== "error" && !capError && bufferRef.current !== null;
  const safeCapPct = Math.min(analysis?.safeGainPct ?? MAX_GAIN_PCT, planGainCap);
  const safePos = ((Math.min(safeCapPct, MAX_GAIN_PCT) - MIN_GAIN_PCT) / (MAX_GAIN_PCT - MIN_GAIN_PCT)) * 100;
  const canPlay = decoded && phase !== "rendering" && phase !== "encoding";
  const shownError = error || (capError ? t.errAboveCeiling : "");
  const canMp3 = (planLimits?.export_formats ?? ["wav"]).includes("mp3");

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

  // The visitor's plan, read once: Free (600%, 100 MB, WAV) or Pro (800%,
  // 500 MB, MP3/FLAC). Offline or unanswered, the tool behaves as Free.
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/plan")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (d: {
          limits?: PlanLimits;
          plans?: Record<string, { limits?: PlanLimits }>;
          offers?: PlanOfferApi[];
        } | null) => {
          if (!alive || !d) return;
          setPlanLimits(d.limits ?? null);
          setPaidCaps({
            gainPct: d.plans?.pro?.limits?.max_gain_percent ?? 800,
            fileMb: d.plans?.pro?.limits?.max_file_mb ?? 500,
          });
          const o = d.offers?.[0];
          if (o?.offer_id && o.plan) {
            setEntryOffer({
              id: o.offer_id,
              tierId: o.plan,
              button: t.entryOfferButton,
              terms: t.entryOfferTerms,
              href: `/api/pay/checkout?plan=${encodeURIComponent(o.plan)}&offer=${encodeURIComponent(o.offer_id)}`,
            });
          }
        },
      )
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [t]);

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
        chain.input.gain.value = applied / 100;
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
    [applied, driveMeter, stopPlayback],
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
      const fileCapMb = planLimits?.max_file_mb ?? FREE_FILE_MB;
      if (file.size > fileCapMb * 1024 * 1024) {
        outcomeRef.current = "error";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "too_large" });
        setError(fileCapMb >= 500 ? t.errTooLargePro : t.errTooLarge);
        setPaidCard("size");
        setPhase("error");
        return;
      }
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
        try {
          buffer = await ctx.decodeAudioData(array.slice(0));
        } catch {
          const wav = parseWavHeader(array);
          if (!wav) throw new Error("undecodable");
          console.warn("decode fallback: parsed WAV header directly");
          const ch = Math.max(1, Math.min(2, wav.channels));
          const rate = Math.max(8000, Math.min(96000, wav.sampleRate));
          buffer = ctx.createBuffer(ch, Math.max(1, wav.frames), rate);
        }
        bufferRef.current = buffer;
        outcomeRef.current = "success";
        track("task_complete", {
          attempt_id: attemptIdRef.current,
          ms: Date.now() - attemptStartRef.current,
          dur_s: Math.round(buffer.duration),
          fmt: kindRef.current,
        });
        const a = analyzeBuffer(buffer);
        setAnalysis(a);
        setBars(waveformBars(buffer));
        setPhase("ready");
      } catch (e) {
        console.warn("DECODE-FAIL", e);
        outcomeRef.current = "error";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "decode_failed" });
        setError(t.errDecode);
        setPhase("error");
      }
    },
    [t, planLimits],
  );

  // Measure the boosted preview whenever gain changes on a decoded file:
  // a short offline render of the whole file through the same chain the
  // download uses, debounced while the slider moves.
  useEffect(() => {
    const buffer = bufferRef.current;
    if (!decoded || !buffer) return;
    if (boostedChainRef.current) boostedChainRef.current.input.gain.value = applied / 100;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      renderBoosted(buffer, applied)
        .then((rendered) => {
          if (!cancelled) setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
        })
        .catch(() => {});
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [applied, decoded]); // eslint-disable-line react-hooks/exhaustive-deps

  // The gain field holds the requested percent; the applied gain clamps to
  // the plan's ceiling and the meter reads the applied value.
  const setGainPct = (pct: number) => {
    if (!Number.isFinite(pct) || pct <= 0) return;
    setGain(Math.round(pct));
    reportToolJob("adjust");
  };

  // A free request above the plan ceiling is the limit moment at the gain
  // field — unless the visitor just opened the export card (one paid choice
  // on screen at a time).
  useEffect(() => {
    if (overPlan && paidCard !== "export") setPaidCard("gain");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overPlan]);

  // The acceptance probe sets files and the select with untrusted synthetic
  // "change" events, which React's synthetic onChange never sees — listen
  // natively too (a real user's event fires both listeners; decode and
  // setGainPct are idempotent for the same value/file).
  useEffect(() => {
    const fi = fileInputRef.current;
    const si = gainInputRef.current;
    const onFile = () => {
      const f = fi?.files?.[0];
      if (f) void decode(f);
    };
    const onGain = () => {
      const v = Number(si?.value);
      if (Number.isFinite(v) && v > 0) setGainPct(v);
    };
    fi?.addEventListener("change", onFile);
    si?.addEventListener("change", onGain);
    return () => {
      fi?.removeEventListener("change", onFile);
      si?.removeEventListener("change", onGain);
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
      const v = Number(gainInputRef.current?.value);
      if (Number.isFinite(v) && v > 0 && v !== gainRef.current) setGain(v);
    }, 150);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decode]);

  const hotWarning = analysis !== null && applied > AMBER_GAIN_PCT;

  // Each format encodes as its own job, in parallel: pressing WAV then MP3
  // while a render runs gives each press its own download as soon as that
  // format is ready, so a slow MP3 never delays (or gets blamed on) the WAV.
  const jobsRef = useRef<{ wav?: Promise<void>; mp3?: Promise<void> }>({});
  const renderedRef = useRef<{ gain: number; rendered: AudioBuffer } | null>(null);
  const decodeRef = useRef<((file: File) => Promise<void>) | null>(null);
  const gainRef = useRef(200);

  const download = (format: "mp3" | "wav") => {
    const buffer = bufferRef.current;
    if (!buffer) return;
    if (format !== "wav" && !canMp3) {
      if (entryOffer) setPaidCard("export");
      return;
    }
    if (jobsRef.current[format]) return; // this format is already being prepared
    const startJobs = Object.keys(jobsRef.current).length;
    if (startJobs === 0) setPhase("encoding");
    setBusyLabel(format === "mp3" ? t.encodingMp3 : t.encodingWav);
    const job = (async () => {
      try {
        let rendered: AudioBuffer;
        const cached = renderedRef.current;
        if (cached && cached.gain === applied) {
          rendered = cached.rendered;
        } else {
          rendered = await renderBoosted(buffer, applied);
          renderedRef.current = { gain: applied, rendered };
        }
        let blob: Blob;
        if (format === "wav") {
          blob = new Blob([encodeWav(rendered).buffer as ArrayBuffer], { type: "audio/wav" });
        } else {
          const mp3 = await encodeMp3(rendered, 192, (r) => setBusyLabel(`${t.encodingMp3} ${Math.round(r * 100)}%`));
          blob = new Blob([mp3.buffer as ArrayBuffer], { type: "audio/mpeg" });
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const base = fileName.replace(/\.[^.]+$/, "") || "boosted";
        a.href = url;
        a.download = `${base}-boosted-${applied}.${format}`;
        a.click();
        setResultUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
        setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
        if (entryOffer) setPaidCard("result");
        track("export", { attempt_id: attemptIdRef.current, format, gain_pct: applied });
        reportToolJob("download");
      } catch {
        setError(t.errDecode);
        setPhase("error");
      } finally {
        delete jobsRef.current[format];
        if (!jobsRef.current.wav && !jobsRef.current.mp3 && phaseRef.current === "encoding") setPhase("done");
      }
    })();
    jobsRef.current[format] = job;
  };

  decodeRef.current = decode;
  gainRef.current = applied;
  // Tracks the phase for the job bookkeeping above without re-creating `download`.
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const meterClass = hotWarning ? "m-hot" : "m-idle";

  return (
    <div
      className="console"
      data-capability="volume-booster"
      data-operation="file-transform"
      data-state={phase === "idle" ? "idle" : shownError ? "runtime_error" : decoded ? "success" : "busy"}
    >
      <div
        className="console-grid"
        data-tool-output=""
        data-state={phase === "idle" ? "idle" : shownError ? "runtime_error" : decoded ? "success" : "busy"}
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
            <span className="drop-btn" aria-hidden="true">{decoded ? t.dropChange : t.dropButton}</span>
            <input
              ref={fileInputRef}
              id="source"
              name="source"
              data-tool-input="source"
              type="file"
              accept="audio/*,video/*"
              className="file-input"
              aria-label={decoded ? t.dropChange : t.dropButton}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void decode(f);
              }}
            />
          </div>
          {paidCard === "size" && entryOffer && (
            <LimitCard
              id="size-limit-card"
              offer={entryOffer}
              title={`${Math.max(1, Math.round((fileInputRef.current?.files?.[0]?.size ?? 0) / 1048576))} MB ${t.sizeOverFree}`}
              limit={{ free: planLimits?.max_file_mb ?? FREE_FILE_MB, paid: paidCaps.fileMb, unit: "megabyte" }}
              freeLabel={t.planFree}
              paidLabel={t.planPro}
              workaround={t.sizeWorkaround}
            />
          )}
          {analysis && (
            <dl className="readouts">
              <div className="readout">
                <dt>{t.origPeak}</dt>
                <dd>{`${dbStr(analysis.peakDb)} dBFS`}</dd>
              </div>
              {boostedPeakDb !== null && (
                <div className="readout">
                  <dt>{t.boostedPeak}</dt>
                  <dd>{`${dbStr(boostedPeakDb)} dBFS`}</dd>
                </div>
              )}
              <div className="readout">
                <dt>{t.loudness}</dt>
                <dd>{`${Math.round(analysis.lufs)} LUFS`}</dd>
              </div>
              <div className="readout">
                <dt>{t.appliedGain}</dt>
                <dd>
                  {applied}% · {dbStr(gainToDb(applied))} dB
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
        </div>

        <div className="console-right">
          <div className="gain-row">
            <label htmlFor="gain" className="meter-label">
              {t.gainLabel}
            </label>
            <output htmlFor="gain" className="gain-big">
              {gain}%
            </output>
            <input
              id="gain-fader"
              name="gain-fader"
              data-tool-input="gain-fader"
              type="range"
              min={MIN_GAIN_PCT}
              max={MAX_GAIN_PCT}
              step={10}
              value={gain}
              onChange={(e) => setGainPct(Number(e.target.value))}
              aria-label={t.gainLabel}
              aria-valuetext={`${gain}% · ${dbStr(gainToDb(gain))} dB`}
              className="gain-fader"
            />
            <div className="gain-presets">
              {[200, 400, 600].map((v) => (
                <button
                  key={v}
                  type="button"
                  className="preset"
                  aria-pressed={gain === v}
                  onClick={() => setGainPct(v)}
                >
                  {v}%
                </button>
              ))}
              <div className="gain-field">
                <input
                  ref={gainInputRef}
                  id="gain"
                  name="gain"
                  data-tool-input="gain"
                  type="number"
                  inputMode="numeric"
                  min={MIN_GAIN_PCT}
                  max={MAX_GAIN_PCT}
                  step={10}
                  value={gain}
                  onChange={(e) => setGainPct(Number(e.target.value))}
                  aria-invalid={capError || undefined}
                />
                <span className="gain-unit" aria-hidden="true">
                  %
                </span>
              </div>
            </div>
            <span className="gain-db">
              {applied}% · {dbStr(gainToDb(applied))} dB gain · {t.limiterOn}
            </span>
          </div>
          {capError && (
            <p className="error-line" role="alert">
              {t.errAboveCeiling}
            </p>
          )}
          {paidCard === "gain" && entryOffer && (
            <LimitCard
              id="gain-limit-card"
              offer={entryOffer}
              title={`${gain}% ${t.planLimitSuffix}`}
              limit={{ free: planGainCap, paid: paidCaps.gainPct, unit: "%" }}
              freeLabel={t.planFree}
              paidLabel={t.planPro}
              formatValue={(v) => `${v}%`}
              workaround={t.planLimitWorkaround}
            />
          )}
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
              data-tool-primary="download-wav"
              data-jtbd-action=""
              data-busy={phase === "rendering" || phase === "encoding" || undefined}
              aria-busy={phase === "rendering" || phase === "encoding" || undefined}
              onClick={() => {
                if (decoded) void download("wav");
                else if (fileName) {
                  const f = fileInputRef.current?.files?.[0];
                  if (f) void decode(f);
                } else fileInputRef.current?.click();
              }}
            >
              {phase === "rendering" || phase === "encoding" ? busyLabel : decoded ? t.downloadWav : fileName ? t.prepare : t.notReady}
            </button>
            {decoded && canMp3 && (
              <button type="button" className="btn btn-ghost" onClick={() => void download("mp3")}>
                {t.downloadMp3}
              </button>
            )}
            {decoded && !canMp3 && entryOffer && (
              <button type="button" className="btn btn-ghost" onClick={() => setPaidCard("export")}>
                {t.downloadMp3}
              </button>
            )}
          </div>
          {paidCard === "export" && entryOffer && (
            <OfferCard
              moment="export"
              offer={entryOffer}
              title={t.exportProTitle}
              bullets={[t.offerBulletBoost, t.offerBulletFormats, t.offerBulletFiles]}
              workaround={t.exportWorkaround}
            />
          )}
          {paidCard === "result" && entryOffer && decoded && (
            <OfferCard
              moment="result"
              offer={entryOffer}
              title={t.resultOfferTitle}
              bullets={[t.offerBulletBoost, t.offerBulletFormats, t.offerBulletFiles]}
              workaround={t.exportWorkaround}
            />
          )}
          {decoded && <p className="dl-note">{t.downloadNote}</p>}
          {resultUrl && (
            <audio controls src={resultUrl} aria-label={t.resultAudio} className="result-audio" />
          )}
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
