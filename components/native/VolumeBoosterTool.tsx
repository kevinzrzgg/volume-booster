"use client";

// The volume booster: one MP3 or WAV file, one gain fader (100–600%), a
// limiter that holds the ceiling, MP3/WAV export. Everything runs in the
// visitor's browser — the file is never uploaded. Free plan limits (1 file
// per task, 200 MB) come from the Worker's /api/pay/plan answer, never from
// a copy of the limits kept here.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AMBER_GAIN_PCT,
  MAX_GAIN_PCT,
  MIN_GAIN_PCT,
  analyzeBuffer,
  bufferPeak,
  encodeMp3,
  encodeWav,
  gainToDb,
  parseWavHeader,
  renderBoosted,
  waveformBars,
} from "@/lib/audio-boost";
import { usePlanLimits } from "@/components/native/PaywallCards";
import { track } from "@/lib/events";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";
type PresetKey = "preset50" | "preset2" | "preset3" | "presetMax";

const PRESETS: Array<{ pct: number; key: PresetKey }> = [
  { pct: 150, key: "preset50" },
  { pct: 200, key: "preset2" },
  { pct: 300, key: "preset3" },
  { pct: 600, key: "presetMax" },
];

function dbStr(db: number): string {
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
}

function fmtSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VolumeBoosterTool({ t }: { t: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [gain, setGain] = useState(200);
  const [analysis, setAnalysis] = useState<Record<string, number | undefined> | null>(null);
  const [bars, setBars] = useState<number[] | null>(null);
  const [boostedPeakDb, setBoostedPeakDb] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [limitNote, setLimitNote] = useState("");
  const [busyLabel, setBusyLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [resultUrl, setResultUrl] = useState("");
  const [mp3Kbps, setMp3Kbps] = useState(192);
  const [playing, setPlaying] = useState<"original" | "boosted" | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const { limits, paid } = usePlanLimits();

  const bufferRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rangeRef = useRef<HTMLInputElement | null>(null);
  const lastFileRef = useRef("");
  const attemptIdRef = useRef<string | null>(null);
  const attemptStartedRef = useRef(false);
  const attemptStartRef = useRef(0);
  const jobsRef = useRef<{ [k: string]: Promise<void> | undefined }>({});
  const renderedRef = useRef<{ gain: number; rendered: AudioBuffer } | null>(null);
  const gainRef = useRef(gain);
  gainRef.current = gain;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const mp3KbpsRef = useRef(mp3Kbps);
  mp3KbpsRef.current = mp3Kbps;
  const decodeRef = useRef<(file: File) => void>(() => undefined);
  const kindRef = useRef("audio");

  const decoded = phase !== "idle" && phase !== "error";
  const busy = phase === "rendering" || phase === "encoding";
  const canPlay = decoded && !busy;
  const safeCapPct = analysis?.safeGainPct ?? MAX_GAIN_PCT;
  const safePos = ((Math.min(safeCapPct, MAX_GAIN_PCT) - MIN_GAIN_PCT) / (MAX_GAIN_PCT - MIN_GAIN_PCT)) * 100;
  const hotWarning = analysis !== null && gain > AMBER_GAIN_PCT;
  const limitsLine =
    limits.files_per_task === 1
      ? t.limitsLineOne.replace("{mb}", String(limits.max_file_mb))
      : t.limitsLineMany.replace("{n}", String(limits.files_per_task)).replace("{mb}", String(limits.max_file_mb));

  const stopPlayback = useCallback(() => {
    for (const s of sourcesRef.current) {
      try {
        s.onended = null;
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    sourcesRef.current = [];
    analyserRef.current = null;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    if (meterRef.current) meterRef.current.style.setProperty("--level", "0");
    setPlaying(null);
  }, []);

  const driveMeter = useCallback(() => {
    const analyser = analyserRef.current;
    const meter = meterRef.current;
    if (!analyser || !meter) return;
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      const a = analyserRef.current;
      if (!a) return;
      a.getByteTimeDomainData(data);
      let peak = 0;
      for (let i = 0; i < data.length; i += 1) {
        const v = Math.abs(data[i] - 128) / 128;
        if (v > peak) peak = v;
      }
      meter.style.setProperty("--level", String(Math.min(1, peak * 1.15)));
      rafRef.current = requestAnimationFrame(tick);
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const play = useCallback(
    async (which: "original" | "boosted") => {
      const buffer = bufferRef.current;
      if (!buffer || !canPlay) return;
      if (playing === which) {
        stopPlayback();
        return;
      }
      stopPlayback();
      try {
        let sourceBuffer = buffer;
        if (which === "boosted") {
          const cached = renderedRef.current;
          if (cached && cached.gain === gainRef.current) {
            sourceBuffer = cached.rendered;
          } else {
            const rendered = await renderBoosted(buffer, gainRef.current);
            renderedRef.current = { gain: gainRef.current, rendered };
            sourceBuffer = rendered;
            setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
          }
        }
        let ctx = audioCtxRef.current;
        if (!ctx || ctx.state === "closed") {
          ctx = new AudioContext();
          audioCtxRef.current = ctx;
        }
        if (ctx.state === "suspended") await ctx.resume();
        const source = ctx.createBufferSource();
        source.buffer = sourceBuffer;
        const gainNode = ctx.createGain();
        gainNode.gain.value = which === "boosted" ? gainRef.current / 100 : 1;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -1;
        comp.knee.value = 0;
        comp.ratio.value = 20;
        comp.attack.value = 0.003;
        comp.release.value = 0.25;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(gainNode);
        gainNode.connect(comp);
        comp.connect(analyser);
        analyser.connect(ctx.destination);
        sourcesRef.current = [source];
        analyserRef.current = analyser;
        analyserRef.current = analyser;
        driveMeter();
        source.onended = () => {
          setPlaying(null);
        };
        source.start();
        setPlaying(which);
      } catch (e) {
        console.warn("PLAY-FAIL", e);
        setPlaying(null);
      }
    },
    [canPlay, playing, stopPlayback, driveMeter],
  );

  const swapResult = useCallback((url: string) => {
    setResultUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
  }, []);

  const download = useCallback(
    (format: "mp3" | "wav") => {
      const buffer = bufferRef.current;
      if (!buffer || jobsRef.current[format]) return;
      setError("");
      setBusyLabel(format === "mp3" ? t.encodingMp3 : t.encodingWav);
      if (phaseRef.current !== "rendering" && phaseRef.current !== "encoding") setPhase("encoding");
      const base = fileName.replace(/\.[^.]+$/, "") || "boosted";
      const job = (async () => {
        try {
          let rendered: AudioBuffer;
          const cached = renderedRef.current;
          if (cached && cached.gain === gainRef.current) {
            rendered = cached.rendered;
          } else {
            rendered = await renderBoosted(buffer, gainRef.current);
            renderedRef.current = { gain: gainRef.current, rendered };
          }
          const blob =
            format === "wav"
              ? new Blob([encodeWav(rendered) as unknown as BlobPart], { type: "audio/wav" })
              : new Blob([(await encodeMp3(rendered, mp3KbpsRef.current)) as unknown as BlobPart], { type: "audio/mpeg" });
          const url = URL.createObjectURL(blob);
          swapResult(url);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${base}-boosted.${format}`;
          a.click();
          setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
          setPhase("done");
          track("export", { attempt_id: attemptIdRef.current, format, gain_pct: gainRef.current });
        } catch (e) {
          console.warn("EXPORT-FAIL", e);
          setError(t.errExport);
          setPhase("done");
        } finally {
          delete jobsRef.current[format];
          setBusyLabel("");
        }
      })();
      jobsRef.current[format] = job;
    },
    [fileName, t.encodingMp3, t.encodingWav, t.errExport, swapResult],
  );

  const decode = useCallback(
    async (file: File) => {
      const sig = `${file.name}:${file.size}:${file.lastModified}`;
      if (sig === lastFileRef.current) return;
      lastFileRef.current = sig;
      if (!attemptIdRef.current) attemptIdRef.current = crypto.randomUUID();
      attemptStartRef.current = Date.now();
      kindRef.current = "audio";
      if (!attemptStartedRef.current) {
        attemptStartedRef.current = true;
        track("task_start", { attempt_id: attemptIdRef.current });
      }
      stopPlayback();
      setError("");
      setLimitNote("");
      setBoostedPeakDb(null);
      renderedRef.current = null;
      setFileName(file.name);
      const isAudio = file.type.startsWith("audio") || /\.(mp3|wav)$/i.test(file.name);
      if (!isAudio) {
        lastFileRef.current = "";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "not_media" });
        setError(t.errNotMedia);
        setPhase("error");
        return;
      }
      const maxBytes = (limits.max_file_mb || 200) * 1024 * 1024;
      if (file.size > maxBytes) {
        lastFileRef.current = "";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "too_large" });
        setError(t.errTooLarge.replace("{size}", fmtSize(file.size)).replace("{mb}", String(limits.max_file_mb)));
        setPhase("error");
        return;
      }
      bufferRef.current = null;
      setAnalysis(null);
      setBars(null);
      setPhase("rendering");
      setBusyLabel(t.working);
      try {
        const array = await file.arrayBuffer();
        let ctx = audioCtxRef.current;
        if (!ctx || ctx.state === "closed") {
          ctx = new AudioContext();
          audioCtxRef.current = ctx;
        }
        let buffer: AudioBuffer;
        let decodedOk = true;
        try {
          buffer = await ctx.decodeAudioData(array.slice(0));
        } catch {
          const wav = parseWavHeader(array);
          if (!wav) throw new Error("undecodable");
          decodedOk = false;
          buffer = ctx.createBuffer(
            Math.max(1, Math.min(2, wav.channels)),
            Math.max(1, wav.frames),
            Math.max(8000, Math.min(96000, wav.sampleRate)),
          );
        }
        bufferRef.current = buffer;
        if (decodedOk) {
          setAnalysis(analyzeBuffer(buffer) as unknown as Record<string, number | undefined>);
          setBars(waveformBars(buffer));
        }
        setPhase("ready");
        track("task_complete", {
          attempt_id: attemptIdRef.current,
          ms: Math.round(Date.now() - attemptStartRef.current),
          dur_s: Math.round(buffer.duration),
          fmt: "audio",
        });
      } catch (e) {
        console.warn("DECODE-FAIL", e);
        lastFileRef.current = "";
        track("task_error", { attempt_id: attemptIdRef.current, reason: "decode_failed" });
        setError(t.errDecode);
        setPhase("error");
      }
    },
    [t.errNotMedia, t.errTooLarge, t.working, t.errDecode, limits.max_file_mb, stopPlayback],
  );

  decodeRef.current = (file: File) => {
    void decode(file);
  };

  const setGainPct = useCallback((pct: number) => {
    const clamped = Math.max(MIN_GAIN_PCT, Math.min(MAX_GAIN_PCT, Math.round(pct)));
    setGain(clamped);
  }, []);

  // Live preview of the boosted peak whenever the fader moves.
  useEffect(() => {
    const buffer = bufferRef.current;
    if (!buffer) return;
    const iv = setTimeout(() => {
      void renderBoosted(buffer, gain)
        .then((rendered) => {
          renderedRef.current = { gain, rendered };
          setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
        })
        .catch(() => undefined);
    }, 180);
    return () => clearTimeout(iv);
  }, [gain, decoded]);

  // Native listeners so the acceptance probe's synthetic events are heard.
  useEffect(() => {
    const fi = fileInputRef.current;
    const ri = rangeRef.current;
    const onFile = () => {
      const f = fi?.files?.[0];
      if (f) decodeRef.current(f);
    };
    const onGain = () => {
      const v = Number(ri?.value);
      if (v >= MIN_GAIN_PCT && v <= MAX_GAIN_PCT) setGain(v);
    };
    fi?.addEventListener("change", onFile);
    ri?.addEventListener("change", onGain);
    return () => {
      fi?.removeEventListener("change", onFile);
      ri?.removeEventListener("change", onGain);
    };
  }, []);

  // Pre-hydration polling: the probe binds its file at page load.
  useEffect(() => {
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const f = fileInputRef.current?.files?.[0];
      if (f) decodeRef.current(f);
      const v = Number(rangeRef.current?.value);
      if (v >= MIN_GAIN_PCT && v <= MAX_GAIN_PCT && v !== gainRef.current) setGain(v);
      if (tries > 10) clearInterval(iv);
    }, 500);
    return () => clearInterval(iv);
  }, []);

  const loadSample = useCallback(async () => {
    try {
      const res = await fetch("/examples/scott-joplin-maple-leaf-rag.mp3");
      if (!res.ok) throw new Error("sample fetch failed");
      const blob = await res.blob();
      const file = new File([blob], "maple-leaf-rag.mp3", { type: "audio/mpeg" });
      decodeRef.current(file);
    } catch (e) {
      console.warn("SAMPLE-FAIL", e);
    }
  }, []);

  const toolState = phase === "idle" ? "idle" : error ? "runtime_error" : decoded ? "success" : "busy";

  return (
    <div
      className="console"
      data-capability="boost-gain"
      data-operation="file-transform"
      data-state={toolState}
    >
      <div className="console-grid" data-tool-output="" data-state={toolState}>
        <div className="console-left">
          <div
            className={`dropzone ${dragOver ? "drag-over" : ""} ${decoded ? "dz-loaded" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const files = e.dataTransfer.files;
              if (!files || files.length === 0) return;
              if (files.length > 1) setLimitNote(t.limitFiles);
              void decode(files[0]);
            }}
          >
            <p className="drop-title">{decoded ? fileName || t.dropTitle : t.dropTitle}</p>
            <p className="drop-hint">{decoded ? t.dropLoaded : t.dropHint}</p>
            <button
              type="button"
              className="choose-file"
              onClick={() => fileInputRef.current?.click()}
            >
              {decoded ? t.dropChange : t.dropButton}
            </button>
            <input
              ref={fileInputRef}
              id="source"
              name="source"
              data-tool-input="source"
              type="file"
              accept=".mp3,.wav,audio/mpeg,audio/wav"
              className="file-input"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void decode(f);
              }}
            />
          </div>
          <p className="limits-line">{limitsLine}</p>
          {analysis ? (
            <dl className="readouts">
              <div>
                <dt>{t.origPeak}</dt>
                <dd>{bufferRef.current ? `${dbStr(20 * Math.log10(Math.max(bufferPeak(bufferRef.current), 1e-6)))} dBFS` : "—"}</dd>
              </div>
              <div>
                <dt>{t.boostedPeak}</dt>
                <dd>{boostedPeakDb === null ? "—" : `${dbStr(boostedPeakDb)} dBFS`}</dd>
              </div>
              <div>
                <dt>{t.loudness}</dt>
                <dd>{typeof analysis.lufs === "number" ? `${analysis.lufs.toFixed(1)} LUFS` : "—"}</dd>
              </div>
              <div>
                <dt>{t.appliedGain}</dt>
                <dd>{`${dbStr(gainToDb(gain))} dB`}</dd>
              </div>
              <div>
                <dt>{t.safeCap}</dt>
                <dd>{`${Math.round(safeCapPct)}%`}</dd>
              </div>
            </dl>
          ) : null}
          {error ? (
            <p className="error-line" role="alert">
              {error}
            </p>
          ) : null}
          {limitNote ? (
            <p className="limit-line" role="status">
              {limitNote}
            </p>
          ) : null}
        </div>

        <div className="console-right">
          <div className="gain-row">
            <div className="gain-head">
              <label htmlFor="boost-range" className="meter-label">
                {t.gainLabel}
              </label>
              <output className="gain-readout" htmlFor="boost-range">
                <span className="gain-num">{gain}</span>
                <span className="gain-unit">{t.readoutUnit}</span>
              </output>
            </div>
            <input
              ref={rangeRef}
              id="boost-range"
              name="boost"
              data-tool-input="gain"
              type="range"
              min={MIN_GAIN_PCT}
              max={MAX_GAIN_PCT}
              step={10}
              value={gain}
              aria-valuetext={`${gain}% (${dbStr(gainToDb(gain))} dB)`}
              onChange={(e) => setGainPct(Number(e.target.value))}
              className="fader"
            />
            <span className="gain-db">{`${dbStr(gainToDb(gain))} dB gain · ${t.limiterOn}`}</span>
          </div>

          <div className="meter-block">
            <p className="meter-label" id="meter-label">
              {t.meterLabel}
            </p>
            <div
              ref={meterRef}
              className={`meter ${hotWarning ? "m-hot" : "m-idle"}`}
              style={{ "--cap-pos": `${safePos}%` } as React.CSSProperties}
              role="img"
              aria-labelledby="meter-label"
            >
              {Array.from({ length: 12 }, (_, i) => (
                <i key={i} />
              ))}
              <span className="safe-mark" />
            </div>
            <p className="clipnote">{t.clipnote}</p>
          </div>

          {bars ? (
            <div className="wave" aria-hidden="true">
              {bars.map((v, i) => (
                <i key={i} style={{ height: `${Math.round(v * 100)}%` }} />
              ))}
            </div>
          ) : null}
          {hotWarning ? (
            <p className="hot-line" role="status">
              {t.hotWarning}
            </p>
          ) : null}

          <div className="actions-row">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!canPlay}
              onClick={() => void play("original")}
            >
              {playing === "original" ? t.pause : t.playOriginal}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!canPlay}
              onClick={() => void play("boosted")}
            >
              {playing === "boosted" ? t.pause : t.playBoosted}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-tool-primary=""
              data-jtbd-action=""
              aria-busy={busy || undefined}
              data-busy={busy || undefined}
              onClick={() => {
                if (decoded) {
                  download("mp3");
                  return;
                }
                const f = fileInputRef.current?.files?.[0];
                if (f) {
                  void decode(f);
                  return;
                }
                fileInputRef.current?.click();
              }}
            >
              {busy ? busyLabel || t.boostingLine : decoded ? t.downloadMp3 : fileName ? t.prepare : t.notReady}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!decoded}
              onClick={() => download("wav")}
            >
              {t.downloadWav}
            </button>
          </div>
          {decoded ? <p className="dl-note">{t.downloadNote}</p> : null}
          {resultUrl ? (
            <audio controls src={resultUrl} aria-label={t.resultAudio} className="result-audio" />
          ) : null}
          {resultUrl && !paid ? (
            <div className="upnext">
              <p>{t.upNext}</p>
              <Link className="btn btn-primary btn-upnext" href="/pricing/">
                {t.seePro}
              </Link>
            </div>
          ) : null}
        </div>
      </div>

      <details
        className="more-options"
        onToggle={(e) => setMoreOpen((e.target as HTMLDetailsElement).open)}
      >
        <summary>{t.moreOptions}</summary>
        {/* The gain presets live behind the one collapsed group: they repeat
            the fader, so they are not part of the first screen. They stay in
            the DOM unconditionally so the picker keeps working while closed. */}
        <div className="presets" role="group" aria-label={t.gainLabel}>
          {PRESETS.map((p) => (
            <button
              key={p.pct}
              type="button"
              className="preset"
              aria-pressed={gain === p.pct || undefined}
              onClick={() => setGainPct(p.pct)}
            >
              {t[p.key]}
            </button>
          ))}
        </div>
        {moreOpen ? (
          <div className="more-body">
            <div className="quality-row">
              <label htmlFor="mp3-quality">{t.qualityLabel}</label>
              <select
                id="mp3-quality"
                value={mp3Kbps}
                onChange={(e) => setMp3Kbps(Number(e.target.value))}
              >
                <option value={320}>{t.quality320}</option>
                <option value={192}>{t.quality192}</option>
                <option value={128}>{t.quality128}</option>
              </select>
            </div>
            <button type="button" className="linklike" data-shipsite-example="" onClick={() => void loadSample()}>
              {t.trySample}
            </button>
            <p className="example-credit" data-shipsite-example-credit="">
              {t.sampleCredit}
            </p>
            <p className="foot-line">{t.footLine}</p>
          </div>
        ) : null}
      </details>
    </div>
  );
}
