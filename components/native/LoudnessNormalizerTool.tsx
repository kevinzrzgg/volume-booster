"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  analyzeBuffer,
  bufferPeak,
  encodeMp3,
  encodeWav,
  gainPctForTarget,
  gainToDb,
  LOUDNESS_TARGETS,
  parseWavHeader,
  renderBoosted,
} from "@/lib/audio-boost";
import { extractAudioWav, isVideoFile, VIDEO_CORE_MB, type EngineStage } from "@/lib/video-export";
import { ResultOfferCard, SizeLimitCard, trackFirstPaidUse, usePlanLimits } from "@/components/native/PaywallCards";
import { track } from "@/lib/events";
import type { UiStrings } from "@/lib/ui-strings";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";

const ACCEPT = "audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.ogg,.oga,.flac,.aac,.mp4,.webm,.mov,.mkv";

function dbStr(db: number): string {
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
}

function targetNote(n: number, t: UiStrings): string {
  if (n === -16) return ` — ${t.normTargetGeneral}`;
  if (n === -14) return ` — ${t.normTargetPodcast}`;
  return ` — ${t.normTargetBroadcast}`;
}

/** On-device loudness normalizer: pick a file, see its LUFS, pick a target, download. */
export default function LoudnessNormalizerTool({ t }: { t: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [target, setTarget] = useState<number>(-16);
  const [measured, setMeasured] = useState<number | null>(null);
  const [peak, setPeak] = useState<number>(0);
  const [error, setError] = useState("");
  const [busyLabel, setBusyLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [resultUrl, setResultUrl] = useState("");
  const [sizeLimitHit, setSizeLimitHit] = useState(false);
  const { limits, paid, plan, proMaxFileMb } = usePlanLimits();

  const bufferRef = useRef<AudioBuffer | null>(null);
  const resultUrlRef = useRef("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const clearResult = () => {
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    resultUrlRef.current = "";
    setResultUrl("");
  };

  // Video files whose sound the browser cannot decode alone: pull the sound
  // track out with the video engine (loaded here, size said first), then
  // measure as usual. Audio files decode directly; a zero-sample WAV keeps
  // its real header instead of failing decodeAudioData.
  const decodeBytes = async (bytes: ArrayBuffer, file: File): Promise<AudioBuffer> => {
    const header = parseWavHeader(bytes);
    if (header && header.frames === 0) {
      return new AudioBuffer({ length: 1, numberOfChannels: header.channels, sampleRate: header.sampleRate });
    }
    const ctx = new AudioContext();
    try {
      return await ctx.decodeAudioData(bytes.slice(0));
    } catch {
      if (!isVideoFile(file)) throw new Error("undecodable");
      const stage = (s: EngineStage) =>
        setBusyLabel(s === "engine" ? t.engineLine.replace("{mb}", String(VIDEO_CORE_MB)) : t.engineStart);
      const wav = await extractAudioWav(file, stage);
      return await ctx.decodeAudioData(wav.slice(0));
    } finally {
      await ctx.close();
    }
  };

  const loadFile = useCallback(
    async (file: File) => {
      clearResult();
      setError("");
      setMeasured(null);
      setSizeLimitHit(false);
      setPhase("idle");
      const maxBytes = (limits.max_file_mb || 100) * 1024 * 1024;
      if (file.size > maxBytes) {
        setSizeLimitHit(!paid);
        setPhase("error");
        if (paid) setError(t.errTooLarge);
        return;
      }
      const name = file.name.toLowerCase();
      const looksMedia =
        file.type.startsWith("audio/") ||
        file.type.startsWith("video/") ||
        /\.(mp3|wav|m4a|ogg|oga|flac|aac|mp4|webm|mov|mkv)$/.test(name);
      if (file.type && !looksMedia) {
        setPhase("error");
        setError(t.errNotMedia);
        return;
      }
      setFileName(file.name);
      setBusyLabel(t.normReading);
      try {
        const bytes = await file.arrayBuffer();
        const buffer = await decodeBytes(bytes, file);
        bufferRef.current = buffer;
        const analysis = analyzeBuffer(buffer);
        setPeak(analysis.peak);
        setMeasured(Number.isFinite(analysis.lufs) ? analysis.lufs : null);
        setPhase("ready");
        track("tool_use", { tool: "loudness-normalizer" });
      } catch {
        bufferRef.current = null;
        setPhase("error");
        setError(t.errNormRead);
      } finally {
        setBusyLabel("");
      }
    },
    [t, limits, paid],
  );

  const onPick = (list: FileList | null) => {
    const file = list?.[0];
    if (file) void loadFile(file);
  };

  const gainPct = measured === null ? 100 : Math.max(1, gainPctForTarget(measured, target));
  const projectedPeak = peak * (gainPct / 100);
  const wouldClip = measured !== null && projectedPeak > 1;

  const download = async () => {
    const buffer = bufferRef.current;
    if (!buffer || phase === "rendering" || phase === "encoding") return;
    setError("");
    setPhase("rendering");
    setBusyLabel(t.normRendering);
    try {
      const rendered = await renderBoosted(buffer, gainPct);
      const peakOut = bufferPeak(rendered);
      setPhase("encoding");
      setBusyLabel(t.normEncoding);
      let blob: Blob;
      let ext = "mp3";
      try {
        const mp3 = await encodeMp3(rendered);
        blob = new Blob([mp3.buffer as ArrayBuffer], { type: "audio/mpeg" });
      } catch {
        blob = new Blob([encodeWav(rendered).buffer as ArrayBuffer], { type: "audio/wav" });
        ext = "wav";
      }
      clearResult();
      const url = URL.createObjectURL(blob);
      resultUrlRef.current = url;
      setResultUrl(url);
      const base = fileName.replace(/\.[^.]+$/, "") || "normalized";
      const a = document.createElement("a");
      a.href = url;
      a.download = `${base}-normalized.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setPhase("done");
      track("download", { tool: "loudness-normalizer", target, clipped: wouldClip, peakOut });
      if (paid && plan !== "free") trackFirstPaidUse(plan);
    } catch {
      setPhase("ready"); // the file and its measurement stay; retry from the same button
      setError(t.errNormRun);
    } finally {
      setBusyLabel("");
    }
  };

  const canRun = phase === "ready" || phase === "done";

  return (
    <div
      className="tool"
      data-tool="loudness-normalizer"
      data-capability="normalize-file"
      data-operation="file-transform"
      data-state={
        phase === "done" ? "success" : phase === "error" ? "runtime_error" : phase === "idle" ? "idle" : "busy"
      }
    >
      <div
        className={`drop${dragOver ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onPick(e.dataTransfer.files);
        }}
      >
        <p className="field-label">{t.normFileLabel}</p>
        <div className="row">
          <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()}>
            {t.normChoose}
          </button>
          <input ref={inputRef} type="file" accept={ACCEPT} hidden onChange={(e) => onPick(e.target.files)} />
          <span className="foot-line">{fileName || t.normHint}</span>
        </div>
      </div>

      {sizeLimitHit && <SizeLimitCard t={t} paid={paid} proMaxFileMb={proMaxFileMb} />}

      <div className="row" style={{ marginTop: 16 }}>
        <div>
          <p className="field-label">{t.normMeasured}</p>
          <p className="readout" data-tool-output="lufs">
            {measured === null ? "—" : `${measured.toFixed(1)} LUFS`}
          </p>
        </div>
        <div>
          <label className="field-label" htmlFor="lufs-target">
            {t.normTarget}
          </label>
          <div className="gain-select">
            <select id="lufs-target" value={target} onChange={(e) => setTarget(Number(e.target.value))}>
              {LOUDNESS_TARGETS.map((n) => (
                <option key={n} value={n}>
                  {`${n} LUFS${targetNote(n, t)}`}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {measured !== null ? (
        <p className="foot-line">
          {t.normGainLine.replace("{pct}", `${gainPct}%`).replace("{db}", `${dbStr(gainToDb(gainPct))} dB`).replace("{target}", String(target))}
        </p>
      ) : null}

      {wouldClip ? (
        <p className="hot-line" role="status">
          {t.normClipLine}
        </p>
      ) : null}

      {busyLabel ? <p className="foot-line">{busyLabel}</p> : null}
      {error ? (
        <p className="error-line" role="alert">
          {error}
        </p>
      ) : null}

      <div className="row" style={{ marginTop: 16 }}>
        <button
          type="button"
          className="btn-primary"
          data-tool-primary="download"
          aria-disabled={!canRun || undefined}
          onClick={() => (canRun ? void download() : inputRef.current?.click())}
        >
          {canRun ? t.normRun : fileName ? busyLabel || t.normReading : t.notReady}
        </button>
        {resultUrl ? (
          <a className="btn-ghost" href={resultUrl} download>
            {t.normAgain}
          </a>
        ) : null}
      </div>

      {resultUrl ? (
        <div data-tool-output="result" style={{ marginTop: 16 }}>
          <audio controls src={resultUrl} aria-label={t.normResult} className="result-audio" />
          <p className="foot-line">
            {t.normAfter}: {target} LUFS
          </p>
        </div>
      ) : null}

      {resultUrl && <ResultOfferCard t={t} paid={paid} />}
    </div>
  );
}
