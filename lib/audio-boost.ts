// The volume booster's engine: file decoding, gain with a hard limiter,
// peak/loudness measurement, offline rendering and WAV/MP3 encoding.
// Pure functions over Web Audio types so measurement scripts can run the
// same code the page runs (lib/audio-boost.ts is imported by the tool and
// by checks/measure-*.mjs).

/** How loud the boosted file may peak: -0.3 dBFS of headroom. */
export const CEILING_LINEAR = 0.966; // ≈ -0.3 dBFS
/** The gain above which the limiter works hard (amber on the meter). */
export const AMBER_GAIN_PCT = 300;
/** Absolute decode guard above the plan limits (the contract's free max_file_mb is 200 MB; Pro allows files up to 5000 MB). The tool enforces the per-plan limit itself via limits.max_file_mb. */
/** Slider bounds, in percent. */
export const MIN_GAIN_PCT = 100;
export const MAX_GAIN_PCT = 600;

export type Analysis = {
  /** Largest absolute sample of the source file, linear. */
  peak: number;
  /** Peak in dBFS (negative). */
  peakDb: number;
  /** Integrated loudness estimate in LUFS (RMS-based approximation). */
  lufs: number;
  /** Highest gain percent that keeps the boosted peak at the ceiling. */
  safeGainPct: number;
};

/** Waveform bars for the display, downsampled peak envelope. */
export function waveformBars(buffer: AudioBuffer, count = 96): number[] {
  const data = buffer.getChannelData(0);
  const block = Math.max(1, Math.floor(data.length / count));
  const bars: number[] = [];
  let max = 0.0001;
  for (let i = 0; i < count; i++) {
    let peak = 0;
    const start = i * block;
    for (let j = start; j < start + block && j < data.length; j += 4) {
      const v = Math.abs(data[j]);
      if (v > peak) peak = v;
    }
    bars.push(peak);
    if (peak > max) max = peak;
  }
  return bars.map((v) => Math.max(0.04, v / max));
}

function rmsLinear(buffer: AudioBuffer): number {
  let sum = 0;
  let n = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 2) {
      sum += data[i] * data[i];
      n++;
    }
  }
  return Math.sqrt(sum / Math.max(1, n));
}

/** Measures the decoded file: peak, loudness estimate, and the gain that
 * just reaches the ceiling (the safe cap the slider marks). */
export function analyzeBuffer(buffer: AudioBuffer): Analysis {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  const peakDb = 20 * Math.log10(Math.max(peak, 1e-6));
  const lufs = -0.691 + 20 * Math.log10(Math.max(rmsLinear(buffer), 1e-6));
  const safeGainPct = peak > 0 ? Math.min(MAX_GAIN_PCT, Math.floor((CEILING_LINEAR / peak) * 100)) : MAX_GAIN_PCT;
  return { peak, peakDb, lufs, safeGainPct };
}

/** Parses a PCM WAV header without decoding: some valid-but-empty files
 * (zero-sample data chunk) are rejected by decodeAudioData even though
 * their RIFF header is well-formed. Returns null when the bytes are not a
 * parsable WAV. */
export function parseWavHeader(bytes: ArrayBuffer): { channels: number; sampleRate: number; frames: number } | null {
  if (bytes.byteLength < 12) return null;
  const v = new DataView(bytes);
  if (v.getUint32(0, false) !== 0x52494646 || v.getUint32(8, false) !== 0x57415645) return null; // RIFF....WAVE
  let off = 12;
  let channels = 0;
  let sampleRate = 0;
  let frames = -1;
  while (off < bytes.byteLength) {
    // A final chunk header may be truncated at end of file; when what is
    // there names `data`, the file simply ends inside the data chunk, which
    // for an empty data chunk is still a valid zero-sample WAV.
    if (off + 8 > bytes.byteLength) {
      if (off + 4 <= bytes.byteLength && v.getUint32(off, false) === 0x64617461) frames = 0;
      break;
    }
    const id = v.getUint32(off, false);
    const size = v.getUint32(off + 4, true);
    if (id === 0x666d7420 && off + 16 <= bytes.byteLength) {
      // fmt : channels @+8, sampleRate @+12
      channels = v.getUint16(off + 8, true);
      sampleRate = v.getUint32(off + 12, true);
    } else if (id === 0x64617461) {
      // data: 16-bit PCM assumed; frames = bytes / (2 * channels)
      const bytesPerFrame = channels > 0 ? 2 * channels : 2;
      frames = Math.floor(size / bytesPerFrame);
    }
    off += 8 + size + (size % 2);
  }
  if (!channels || !sampleRate || frames < 0) return null;
  return { channels, sampleRate, frames: Math.min(frames, 48000 * 3600) };
}

/** Gain percent → dB (200% = +6.0 dB). */
export function gainToDb(pct: number): number {
  return 20 * Math.log10(pct / 100);
}

/** tanh soft clip shaped to the ceiling: the last line of defence after the
 * compressor. Nothing the limiter misses may pass 0 dBFS. */
function clipCurve() {
  const n = 2048;
  const curve = new Float32Array(n);
  const scale = CEILING_LINEAR / Math.tanh(1);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = scale * Math.tanh(x);
  }
  return curve;
}

/** Builds the boost chain inside `ctx`: gain → compressor (the limiter's
 * fast work) → soft clip at the ceiling. Always on — there is no way to
 * turn the limiter off, by design. */
export function buildBoostChain(ctx: BaseAudioContext, gainPct: number): { input: GainNode; output: AudioNode } {
  const input = ctx.createGain();
  input.gain.value = gainPct / 100;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -10;
  compressor.knee.value = 6;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;
  const shaper = ctx.createWaveShaper();
  shaper.curve = clipCurve();
  shaper.oversample = "4x";
  const makeup = ctx.createGain();
  makeup.gain.value = 1;
  input.connect(compressor).connect(shaper).connect(makeup);
  return { input, output: makeup };
}

/** Renders the boosted file offline at full length. */
export async function renderBoosted(buffer: AudioBuffer, gainPct: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext({
    numberOfChannels: Math.min(2, buffer.numberOfChannels),
    length: buffer.length,
    sampleRate: buffer.sampleRate,
  });
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const { input, output } = buildBoostChain(ctx, gainPct);
  source.connect(input);
  output.connect(ctx.destination);
  source.start();
  return ctx.startRendering();
}

/** Target loudness presets a loudness normalizer offers, in LUFS. */
export const LOUDNESS_TARGETS = [-16, -14, -23] as const;

/** Gain percent that lands the file's measured loudness on `targetLufs`. */
export function gainPctForTarget(measuredLufs: number, targetLufs: number): number {
  const deltaDb = targetLufs - measuredLufs;
  return Math.round(100 * Math.pow(10, deltaDb / 20));
}

/** 16-bit PCM WAV (RIFF) encoder. */
export function encodeWav(buffer: AudioBuffer): Uint8Array {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = frames * channels * bytesPerSample;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);
  const write = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  const chans: Float32Array[] = [];
  for (let c = 0; c < channels; c++) chans.push(buffer.getChannelData(c));
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i]));
      view.setInt16(offset, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      offset += 2;
    }
  }
  return out;
}

/** MP3 encoder via lamejs, loaded on first MP3 export. */
export async function encodeMp3(buffer: AudioBuffer, kbps = 192, onProgress?: (ratio: number) => void): Promise<Uint8Array> {
  const lame = (await import("@breezystack/lamejs")).default as unknown as {
    Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => {
      encodeBuffer: (l: Int16Array, r?: Int16Array) => Int8Array;
      flush: () => Int8Array;
    };
  };
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new lame.Mp3Encoder(channels, buffer.sampleRate, kbps);
  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  const blockSize = 1152 * 40;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < left.length; i += blockSize) {
    const l = floatToInt16(left.subarray(i, i + blockSize));
    const r = channels > 1 ? floatToInt16(right.subarray(i, i + blockSize)) : undefined;
    const encoded = encoder.encodeBuffer(l, r);
    if (encoded.length) chunks.push(new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength));
    if (onProgress) onProgress(Math.min(1, (i + blockSize) / left.length));
  }
  const end = encoder.flush();
  if (end.length) chunks.push(new Uint8Array(end.buffer, end.byteOffset, end.byteLength));
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function floatToInt16(data: Float32Array): Int16Array {
  const out = new Int16Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = Math.max(-1, Math.min(1, data[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

/** Peak of a rendered buffer, for the boosted-peak readout and checks. */
export function bufferPeak(buffer: AudioBuffer): number {
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i++) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}
