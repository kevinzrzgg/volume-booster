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
  MAX_FILE_BYTES,
  parseWavHeader,
  renderBoosted,
} from "@/lib/audio-boost";
import { track } from "@/lib/events";

type Phase = "idle" | "ready" | "rendering" | "encoding" | "done" | "error";

const ACCEPT = "audio/*,video/mp4,video/webm,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm";

function dbStr(db: number): string {
  return `${db >= 0 ? "+" : ""}${db.toFixed(1)}`;
}

/** On-device loudness normalizer: pick a file, see its LUFS, pick a target, download. */
export default function LoudnessNormalizerTool() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [target, setTarget] = useState<number>(-16);
  const [measured, setMeasured] = useState<number | null>(null);
  const [peak, setPeak] = useState<number>(0);
  const [error, setError] = useState("");
  const [busyLabel, setBusyLabel] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [resultUrl, setResultUrl] = useState("");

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

  const loadFile = useCallback(async (file: File) => {
    clearResult();
    setError("");
    setMeasured(null);
    setPhase("idle");
    if (file.size > MAX_FILE_BYTES) {
      setPhase("error");
      setError("That file is over 200 MB. Pick a smaller one.");
      return;
    }
    const name = file.name.toLowerCase();
    const looksAudio =
      file.type.startsWith("audio/") ||
      file.type.startsWith("video/") ||
      /\.(mp3|wav|m4a|ogg|flac|mp4|webm|aac)$/.test(name);
    if (file.type && !looksAudio) {
      setPhase("error");
      setError("That format is not supported. Use MP3, WAV, M4A, OGG, FLAC, MP4 or WebM.");
      return;
    }
    setFileName(file.name);
    setBusyLabel("Reading the file…");
    try {
      const bytes = await file.arrayBuffer();
      const header = parseWavHeader(bytes);
      let buffer: AudioBuffer;
      if (header && header.frames === 0) {
        buffer = new AudioBuffer({ length: 1, numberOfChannels: header.channels, sampleRate: header.sampleRate });
      } else {
        const ctx = new AudioContext();
        try {
          buffer = await ctx.decodeAudioData(bytes.slice(0));
        } finally {
          await ctx.close();
        }
      }
      bufferRef.current = buffer;
      const analysis = analyzeBuffer(buffer);
      setPeak(analysis.peak);
      setMeasured(Number.isFinite(analysis.lufs) ? analysis.lufs : null);
      setPhase("ready");
      track("tool_use", { tool: "loudness-normalizer" });
    } catch {
      bufferRef.current = null;
      setPhase("error");
      setError("That file could not be read. It may be corrupt, or it is not a supported audio format.");
    } finally {
      setBusyLabel("");
    }
  }, []);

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
    setBusyLabel("Normalizing…");
    try {
      const rendered = await renderBoosted(buffer, gainPct);
      const peakOut = bufferPeak(rendered);
      setPhase("encoding");
      setBusyLabel("Encoding…");
      const wav = encodeWav(rendered);
      let blob: Blob;
      let ext = "wav";
      try {
        const mp3 = await encodeMp3(rendered);
        blob = new Blob([mp3.buffer as ArrayBuffer], { type: "audio/mpeg" });
        ext = "mp3";
      } catch {
        blob = new Blob([wav.buffer as ArrayBuffer], { type: "audio/wav" });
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
    } catch {
      setPhase("ready");
      setError("The file could not be normalized. Try it again, or pick a different file.");
    } finally {
      setBusyLabel("");
    }
  };

  const canRun = phase === "ready" || phase === "done";

  return (
    <div className="tool" data-tool="loudness-normalizer">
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
        <p className="field-label">Audio file</p>
        <div className="row">
          <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()}>
            Choose a file
          </button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(e) => onPick(e.target.files)}
          />
          <span className="foot-line">{fileName || "MP3, WAV, M4A, OGG, FLAC, MP4 or WebM. Nothing is uploaded."}</span>
        </div>
      </div>

      <div className="row" style={{ marginTop: 16 }}>
        <div>
          <p className="field-label">Measured loudness</p>
          <p className="readout" data-tool-output="lufs">
            {measured === null ? "—" : `${measured.toFixed(1)} LUFS`}
          </p>
        </div>
        <div>
          <label className="field-label" htmlFor="lufs-target">
            Target loudness
          </label>
          <select
            id="lufs-target"
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
          >
            {LOUDNESS_TARGETS.map((n) => (
              <option key={n} value={n}>
                {n} LUFS{n === -16 ? " — general" : n === -14 ? " — YouTube / podcasts" : " — broadcast"}
              </option>
            ))}
          </select>
        </div>
      </div>

      {measured !== null ? (
        <p className="foot-line">
          Gain applied: {gainPct}% ({dbStr(gainToDb(gainPct))} dB) to land on {target} LUFS.
        </p>
      ) : null}

      {wouldClip ? (
        <p className="hot-line" role="status">
          This target may sound off: the file’s peaks would pass 0 dBFS, so the limiter holds them and the loudest moments can sound a little squeezed. A quieter target, or a file with more headroom, stays cleaner. The download still runs — you decide.
        </p>
      ) : null}

      {busyLabel ? <p className="foot-line">{busyLabel}</p> : null}
      {error ? (
        <p className="error-line" role="alert">
          {error}
        </p>
      ) : null}

      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn-primary" disabled={!canRun} onClick={() => void download()}>
          Download normalized file
        </button>
        {resultUrl ? (
          <a className="btn-ghost" href={resultUrl} download>
            Save again
          </a>
        ) : null}
      </div>
    </div>
  );
}
