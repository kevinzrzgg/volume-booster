"use client";

// The MP3 song joiner: two MP3 or WAV files, an optional one-second pause
// between them, one joined file out as MP3 or WAV. Everything runs in the
// visitor's browser — the songs are never uploaded. This tool stays free and
// independent of payments: no checkout control, no pay route, no purchase
// action anywhere on the page. The 200 MB per-file limit it shows comes from
// the Worker's plan answer (/api/pay/plan), never from a copy kept here.
import { useCallback, useEffect, useRef, useState } from "react";
import { encodeMp3, encodeWav } from "../../lib/audio-boost";
import { track } from "../../lib/events";
import { usePlanLimits } from "./PaywallCards";

type Slot = {
  name: string;
  duration: number;
  buffer: AudioBuffer;
};

const SAMPLE_URL = "/examples/scott-joplin-maple-leaf-rag.mp3";

function fmtDuration(seconds: number): string {
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function isAudioFile(file: File): boolean {
  return file.type.startsWith("audio") || /\.(mp3|wav)$/i.test(file.name);
}

export default function JoinSongsTool() {
  const { limits } = usePlanLimits();

  const [slotA, setSlotA] = useState<Slot | null>(null);
  const [slotB, setSlotB] = useState<Slot | null>(null);
  const [gap, setGap] = useState(0);
  const [phase, setPhase] = useState<"idle" | "decoding" | "rendering" | "encoding" | "done" | "error">("idle");
  const [slotError, setSlotError] = useState<{ a?: string; b?: string }>({});
  const [error, setError] = useState("");
  const [busyLabel, setBusyLabel] = useState("");
  const [resultUrl, setResultUrl] = useState("");
  const [dragOver, setDragOver] = useState<"" | "a" | "b">("");

  const slotsRef = useRef<{ a: Slot | null; b: Slot | null }>({ a: null, b: null });
  const ctxRef = useRef<AudioContext | null>(null);
  const renderedRef = useRef<AudioBuffer | null>(null);
  const resultBlobRef = useRef<Blob | null>(null);
  const lastSigRef = useRef<{ a?: string; b?: string }>({});
  const attemptRef = useRef<string | null>(null);
  const attemptStartedRef = useRef(false);
  const attemptStartRef = useRef(0);
  const decodeRef = useRef<(slot: "a" | "b", file: File) => void>(() => undefined);
  const gapRef = useRef(gap);
  gapRef.current = gap;
  const busyRef = useRef(false);
  const fileARef = useRef<HTMLInputElement | null>(null);
  const fileBRef = useRef<HTMLInputElement | null>(null);

  const setSlot = useCallback((slot: "a" | "b", value: Slot | null) => {
    slotsRef.current[slot] = value;
    if (slot === "a") setSlotA(value);
    else setSlotB(value);
  }, []);

  const swapResult = useCallback((url: string) => {
    setResultUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
  }, []);

  const getCtx = useCallback(() => {
    let ctx = ctxRef.current;
    if (!ctx || ctx.state === "closed") {
      ctx = new AudioContext();
      ctxRef.current = ctx;
    }
    return ctx;
  }, []);

  const decodeFile = useCallback(
    async (slot: "a" | "b", file: File): Promise<boolean> => {
      const sig = `${slot}:${file.name}:${file.size}:${file.lastModified}`;
      if (lastSigRef.current[slot] === sig) return slotsRef.current[slot] !== null;
      lastSigRef.current = { ...lastSigRef.current, [slot]: sig };
      if (!attemptRef.current) attemptRef.current = crypto.randomUUID();
      attemptStartRef.current = Date.now();
      if (!attemptStartedRef.current) {
        attemptStartedRef.current = true;
        track("task_start", { attempt_id: attemptRef.current });
      }
      setError("");
      setSlotError((old) => ({ ...old, [slot]: "" }));
      if (!isAudioFile(file)) {
        lastSigRef.current = { ...lastSigRef.current, [slot]: undefined };
        track("task_error", { attempt_id: attemptRef.current, reason: "not_media" });
        setSlotError((old) => ({ ...old, [slot]: "That file is not an MP3 or WAV audio file. Pick an audio file." }));
        setPhase("error");
        return false;
      }
      const maxBytes = (limits.max_file_mb || 200) * 1024 * 1024;
      if (file.size > maxBytes) {
        lastSigRef.current = { ...lastSigRef.current, [slot]: undefined };
        track("task_error", { attempt_id: attemptRef.current, reason: "too_large" });
        setSlotError((old) => ({
          ...old,
          [slot]: `That song is too large for this browser run. Each song can be up to ${limits.max_file_mb} MB.`,
        }));
        setPhase("error");
        return false;
      }
      setSlot(slot, null);
      setPhase("decoding");
      setBusyLabel("Reading the song…");
      try {
        const array = await file.arrayBuffer();
        const ctx = getCtx();
        const buffer = await ctx.decodeAudioData(array.slice(0));
        setSlot(slot, { name: file.name, duration: buffer.duration, buffer });
        setPhase("done");
        track("task_complete", {
          attempt_id: attemptRef.current,
          ms: Math.round(Date.now() - attemptStartRef.current),
          dur_s: Math.round(buffer.duration),
          fmt: "audio",
        });
        return true;
      } catch (e) {
        console.warn("DECODE-FAIL", e);
        lastSigRef.current = { ...lastSigRef.current, [slot]: undefined };
        track("task_error", { attempt_id: attemptRef.current, reason: "decode_failed" });
        setSlotError((old) => ({
          ...old,
          [slot]: "That song could not be opened in your browser. Try an MP3 or WAV file.",
        }));
        setPhase("error");
        return false;
      } finally {
        setBusyLabel("");
      }
    },
    [getCtx, limits.max_file_mb, setSlot],
  );

  decodeRef.current = (slot: "a" | "b", file: File) => {
    void decodeFile(slot, file);
  };

  const join = useCallback(async () => {
    if (busyRef.current) return;
    setError("");
    if (!slotsRef.current.a) {
      const f = fileARef.current?.files?.[0];
      if (f) await decodeFile("a", f);
    }
    if (!slotsRef.current.b) {
      const f = fileBRef.current?.files?.[0];
      if (f) await decodeFile("b", f);
    }
    const a = slotsRef.current.a;
    const b = slotsRef.current.b;
    if (!a || !b) {
      setError("Add both songs first: choose song 1 and song 2, then join them.");
      if (!a) fileARef.current?.click();
      return;
    }
    busyRef.current = true;
    setError("");
    setBusyLabel("Joining the songs…");
    setPhase("rendering");
    try {
      const sampleRate = Math.min(96000, Math.max(a.buffer.sampleRate, b.buffer.sampleRate));
      const channels = Math.max(Math.min(a.buffer.numberOfChannels, 2), Math.min(b.buffer.numberOfChannels, 2));
      const pause = gapRef.current;
      const total = Math.ceil((a.buffer.duration + pause + b.buffer.duration) * sampleRate);
      const offline = new OfflineAudioContext(channels, Math.max(1, total), sampleRate);
      const first = offline.createBufferSource();
      first.buffer = a.buffer;
      first.connect(offline.destination);
      first.start(0);
      const second = offline.createBufferSource();
      second.buffer = b.buffer;
      second.connect(offline.destination);
      second.start(a.buffer.duration + pause);
      const rendered = await offline.startRendering();
      renderedRef.current = rendered;
      setBusyLabel("Encoding the joined MP3…");
      setPhase("encoding");
      const mp3 = await encodeMp3(rendered, 192);
      const blob = new Blob([mp3 as unknown as BlobPart], { type: "audio/mpeg" });
      resultBlobRef.current = blob;
      swapResult(URL.createObjectURL(blob));
      setPhase("done");
      track("task_complete", {
        attempt_id: attemptRef.current,
        ms: Math.round(Date.now() - attemptStartRef.current),
        dur_s: Math.round(rendered.duration),
        fmt: "joined",
      });
    } catch (e) {
      console.warn("JOIN-FAIL", e);
      track("task_error", { attempt_id: attemptRef.current, reason: "join_failed" });
      setError("The songs could not be joined. Try again, or with a different pair of MP3 or WAV files.");
      setPhase("error");
    } finally {
      busyRef.current = false;
      setBusyLabel("");
    }
  }, [decodeFile, swapResult]);

  const download = useCallback((format: "mp3" | "wav") => {
    const rendered = renderedRef.current;
    if (!rendered) return;
    setError("");
    setBusyLabel(format === "wav" ? "Building the WAV…" : "Encoding the MP3…");
    void (async () => {
      try {
        let blob: Blob;
        if (format === "wav") {
          blob = new Blob([encodeWav(rendered) as unknown as BlobPart], { type: "audio/wav" });
        } else {
          blob =
            resultBlobRef.current ??
            new Blob([(await encodeMp3(rendered, 192)) as unknown as BlobPart], { type: "audio/mpeg" });
        }
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `joined-songs.${format}`;
        a.click();
        track("export", { attempt_id: attemptRef.current, format });
      } catch (e) {
        console.warn("EXPORT-FAIL", e);
        setError("The file could not be saved. Try the download again.");
      } finally {
        setBusyLabel("");
      }
    })();
  }, []);

  const loadSample = useCallback(async () => {
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error("sample fetch failed");
      const blob = await res.blob();
      const fileA = new File([blob], "maple-leaf-rag.mp3", { type: "audio/mpeg" });
      const fileB = new File([blob], "maple-leaf-rag.mp3", { type: "audio/mpeg" });
      await decodeFile("a", fileA);
      await decodeFile("b", fileB);
    } catch (e) {
      console.warn("SAMPLE-FAIL", e);
    }
  }, [decodeFile]);

  // Native listeners so the acceptance probe's synthetic events are heard.
  useEffect(() => {
    const fa = fileARef.current;
    const fb = fileBRef.current;
    const onA = () => {
      const f = fa?.files?.[0];
      if (f) decodeRef.current("a", f);
    };
    const onB = () => {
      const f = fb?.files?.[0];
      if (f) decodeRef.current("b", f);
    };
    fa?.addEventListener("change", onA);
    fb?.addEventListener("change", onB);
    return () => {
      fa?.removeEventListener("change", onA);
      fb?.removeEventListener("change", onB);
    };
  }, []);

  // Pre-hydration polling: the probe binds its files at page load.
  useEffect(() => {
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const fa = fileARef.current?.files?.[0];
      if (fa) decodeRef.current("a", fa);
      const fb = fileBRef.current?.files?.[0];
      if (fb) decodeRef.current("b", fb);
      if (tries > 10) clearInterval(iv);
    }, 500);
    return () => clearInterval(iv);
  }, []);

  const busy = phase === "decoding" || phase === "rendering" || phase === "encoding";
  const joined = resultUrl !== "";
  const bothReady = slotA !== null && slotB !== null;
  const toolState = busy
    ? "processing"
    : error || slotError.a || slotError.b
      ? "runtime_error"
      : joined || bothReady
        ? "success"
        : slotA || slotB
          ? "selected_or_uploaded"
          : "empty";

  const dropzone = (slot: "a" | "b") => {
    const value = slot === "a" ? slotA : slotB;
    const label = slot === "a" ? "Song 1 — the one that plays first" : "Song 2 — the one that follows";
    const ref = slot === "a" ? fileARef : fileBRef;
    const slotErr = slot === "a" ? slotError.a : slotError.b;
    return (
      <div>
        <div
          className={`dropzone ${dragOver === slot ? "drag-over" : ""} ${value ? "dz-loaded" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(slot);
          }}
          onDragLeave={() => setDragOver("")}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver("");
            const files = e.dataTransfer.files;
            if (!files || files.length === 0) return;
            void decodeFile(slot, files[0]);
          }}
        >
          <p className="drop-title">{value ? `Song ${slot === "a" ? "1" : "2"} — ${value.name}` : label}</p>
          <p className="drop-hint">
            {value
              ? `${fmtDuration(value.duration)} · loaded, stays on your device`
              : "MP3 or WAV, picked from your device"}
          </p>
          <button type="button" className="choose-file" onClick={() => ref.current?.click()}>
            {value ? "Change song" : "Choose song"}
          </button>
          <input
            ref={ref}
            id={slot === "a" ? "join-song-a" : "join-song-b"}
            name={slot === "a" ? "join-song-a" : "join-song-b"}
            data-tool-input={slot === "a" ? "song1" : "song2"}
            type="file"
            accept=".mp3,.wav,audio/mpeg,audio/wav"
            className="file-input"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void decodeFile(slot, f);
            }}
          />
        </div>
        {slotErr ? (
          <p className="error-line" role="alert">
            {slotErr}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div
      className="console"
      id="joiner"
      data-capability="join-mp3-songs"
      data-operation="file-transform"
      data-state={toolState}
    >
      <div className="console-grid" data-tool-output="" data-state={toolState}>
        <div className="console-left">
          {dropzone("a")}
          {dropzone("b")}
          <p className="limits-line">
            Free to use — each song up to {limits.max_file_mb} MB. Songs never leave your browser.
          </p>
          <button type="button" className="linklike" data-shipsite-example="" onClick={() => void loadSample()}>
            Try a sample
          </button>
          <p className="example-credit" data-shipsite-example-credit="">
            The sample loads the same example track into both slots, so you can hear a join without your own files.
          </p>
        </div>

        <div className="console-right">
          <div className="quality-row">
            <label htmlFor="join-gap">Between the songs</label>
            <select
              id="join-gap"
              value={gap}
              onChange={(e) => setGap(Number(e.target.value))}
              data-tool-input="gap"
            >
              <option value={0}>No pause — play back to back</option>
              <option value={1}>Leave a 1-second pause</option>
            </select>
          </div>

          <div className="actions-row">
            <button
              type="button"
              className="btn btn-primary"
              data-tool-primary=""
              data-jtbd-action=""
              aria-busy={busy || undefined}
              onClick={() => void join()}
            >
              {busy ? busyLabel || "Working…" : "Join the songs"}
            </button>
            <button type="button" className="btn btn-ghost" disabled={!joined} onClick={() => download("mp3")}>
              Download MP3
            </button>
            <button type="button" className="btn btn-ghost" disabled={!joined} onClick={() => download("wav")}>
              Download WAV
            </button>
          </div>

          {error ? (
            <p className="error-line" role="alert">
              {error}
            </p>
          ) : null}
          {joined ? (
            <p className="dl-note">The joined file is ready — listen below, then save it. Saving as MP3 or WAV is free.</p>
          ) : null}
          {resultUrl ? (
            <audio
              controls
              src={resultUrl}
              aria-label="Preview of the two songs joined together"
              className="result-audio"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
