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
  renderBoosted,
  waveformBars,
} from "@/lib/audio-boost";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";

const PRESETS = [100, 150, 200, 300];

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
  const [hotWarning, setHotWarning] = useState(false);

  const bufferRef = useRef<AudioBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const boostedChainRef = useRef<{ input: GainNode; output: AudioNode } | null>(null);
  const sourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState<"original" | "boosted" | null>(null);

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
    },
    [gain, driveMeter, stopPlayback],
  );

  const decode = useCallback(
    async (file: File) => {
      stopPlayback();
      setError("");
      setBoostedPeakDb(null);
      setFileName(file.name);
      setFileKind(file.type.startsWith("video") || /\.(mp4|webm|mov|mkv)$/i.test(file.name) ? "video" : "audio");
      if (file.size > MAX_FILE_BYTES) {
        setError(t.errTooLarge);
        setPhase("error");
        return;
      }
      setPhase("rendering");
      setBusyLabel(t.working);
      try {
        const array = await file.arrayBuffer();
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = audioCtxRef.current ?? new Ctx();
        audioCtxRef.current = ctx;
        const buffer = await ctx.decodeAudioData(array);
        bufferRef.current = buffer;
        const a = analyzeBuffer(buffer);
        setAnalysis(a);
        setBars(waveformBars(buffer));
        setGain(Math.max(MIN_GAIN_PCT, Math.min(200, a.safeGainPct)));
        setPhase("ready");
      } catch {
        setError(t.errDecode);
        setPhase("error");
      }
    },
    [t],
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
    setHotWarning(pct > AMBER_GAIN_PCT);
  };

  const download = async (format: "mp3" | "wav") => {
    const buffer = bufferRef.current;
    if (!buffer || phase === "rendering" || phase === "encoding") return;
    setPhase("encoding");
    setBusyLabel(format === "mp3" ? t.encodingMp3 : t.encodingWav);
    try {
      const rendered = await renderBoosted(buffer, gain);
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
      a.download = `${base}-boosted-${gain}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setBoostedPeakDb(20 * Math.log10(Math.max(bufferPeak(rendered), 1e-6)));
      setPhase("done");
    } catch {
      setError(t.errDecode);
      setPhase("error");
    }
  };

  const meterClass = hotWarning || (analysis !== null && gain > AMBER_GAIN_PCT) ? "m-hot" : "m-idle";

  return (
    <div
      className="console"
      data-tool-primary={phase === "idle" ? "dropzone" : "boost"}
      data-capability="volume-booster"
      data-operation="file-transform"
    >
      <div className="console-grid">
        <div className="console-left">
          <input
            ref={fileInputRef}
            id="vb-file"
            type="file"
            accept="audio/*,video/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void decode(f);
            }}
            hidden
          />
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
              const f = e.dataTransfer.files?.[0];
              if (f) void decode(f);
            }}
          >
            <p className="drop-title">{fileName || t.dropTitle}</p>
            <p className="drop-hint">{decoded ? (fileKind === "video" ? t.videoNote : t.dropHint) : t.dropHint}</p>
            <button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>
              {decoded ? t.dropChange : t.dropButton}
            </button>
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
        </div>

        <div className="console-right">
          <div className="gain-row">
            <span className="gain-value">{gain}%</span>
            <span className="gain-db">
              {dbStr(gainToDb(gain))} dB gain · {t.limiterOn}
            </span>
          </div>
          <div className="fader">
            <label htmlFor="gain" className="meter-label">
              {t.gainLabel}
            </label>
            <input
              type="range"
              id="gain"
              min={MIN_GAIN_PCT}
              max={MAX_GAIN_PCT}
              step={10}
              value={gain}
              disabled={!decoded}
              aria-valuetext={`${gain} percent, ${dbStr(gainToDb(gain))} dB`}
              onChange={(e) => setGainPct(Number(e.target.value))}
            />
            <output htmlFor="gain" className="meter-label">
              {gain}%
            </output>
          </div>
          <div className="presets" role="group" aria-label={t.presetsLabel}>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className="preset"
                aria-pressed={gain === p}
                disabled={!decoded}
                onClick={() => setGainPct(p)}
              >
                {p}%
                <span className="preset-db">{dbStr(gainToDb(p))} dB</span>
              </button>
            ))}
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
              data-busy={phase === "rendering" || phase === "encoding" || undefined}
              aria-busy={phase === "rendering" || phase === "encoding" || undefined}
              aria-disabled={!decoded || phase === "rendering" || phase === "encoding" || undefined}
              onClick={() => (decoded && phase !== "rendering" && phase !== "encoding" ? void download("mp3") : fileInputRef.current?.click())}
            >
              {phase === "rendering" || phase === "encoding" ? busyLabel : decoded ? t.downloadMp3 : t.notReady}
            </button>
            {decoded && (
              <button type="button" className="btn btn-ghost" onClick={() => phase !== "rendering" && phase !== "encoding" && void download("wav")}>
                {phase === "encoding" && busyLabel.includes("WAV") ? busyLabel : t.downloadWav}
              </button>
            )}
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
        </div>
      </div>
      <p className="foot-line">{t.footLine}</p>
    </div>
  );
}
