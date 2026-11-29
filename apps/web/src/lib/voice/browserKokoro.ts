"use client";
/**
 * Kokoro voices on the visitor's own device (Prompt 9b). Drives the kokoro-js module worker
 * (public/vendor/kokoro-js-1.2.1/kokoro-worker.js) and turns a screenplay into a VoiceTrack
 * with measured per-line WAVs, exactly like services/voice/synth.py does on the CPU worker.
 * Audio is kept in IndexedDB per project, so it survives reloads and never leaves the device.
 */
import type { Screenplay, VoiceTrack, VoiceTrackLine } from "../contracts";

export const KOKORO_JS = { version: "1.2.1", model: "onnx-community/Kokoro-82M-v1.0-ONNX", dtype: "q8" } as const;
const WORKER_URL = `/vendor/kokoro-js-${KOKORO_JS.version}/kokoro-worker.js`;
const SR = 24000;

type WorkerMsg =
  | { type: "progress"; file: string; loaded: number; total: number }
  | { type: "ready"; voices: string[]; device: string }
  | { type: "audio"; id: string; audio: Float32Array; sampleRate: number; synthSeconds: number }
  | { type: "error"; id: string | null; message: string };

export function browserVoiceSupport(): { ok: boolean; reason?: string } {
  if (typeof window === "undefined") return { ok: false, reason: "Not in a browser." };
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") return { ok: false, reason: "This browser can't run the voice model (needs Web Workers and WebAssembly)." };
  return { ok: true };
}

class KokoroClient {
  private worker: Worker | null = null;
  private ready: Promise<{ voices: string[]; device: string }> | null = null;
  private pending = new Map<string, { resolve: (v: { audio: Float32Array; sampleRate: number; synthSeconds: number }) => void; reject: (e: Error) => void }>();
  private onProgress: ((loaded: number, total: number) => void) | null = null;
  private files = new Map<string, { loaded: number; total: number }>();

  load(onProgress?: (loaded: number, total: number) => void) {
    this.onProgress = onProgress ?? null;
    if (this.ready) return this.ready;
    this.worker = new Worker(WORKER_URL, { type: "module", name: "cineink-kokoro" });
    this.ready = new Promise((resolve, reject) => {
      this.worker!.onerror = (e) => {
        this.ready = null;
        reject(new Error(e.message || "The voice worker failed to start."));
      };
      this.worker!.onmessage = (ev: MessageEvent<WorkerMsg>) => {
        const m = ev.data;
        if (m.type === "progress") {
          this.files.set(m.file, { loaded: m.loaded, total: m.total });
          let l = 0;
          let t = 0;
          this.files.forEach((f) => {
            l += f.loaded;
            t += f.total;
          });
          this.onProgress?.(l, t);
        } else if (m.type === "ready") resolve({ voices: m.voices, device: m.device });
        else if (m.type === "audio") {
          this.pending.get(m.id)?.resolve(m);
          this.pending.delete(m.id);
        } else if (m.type === "error") {
          if (m.id && this.pending.has(m.id)) {
            this.pending.get(m.id)!.reject(new Error(m.message));
            this.pending.delete(m.id);
          } else {
            this.ready = null;
            reject(new Error(m.message));
          }
        }
      };
      this.worker!.postMessage({ type: "load" });
    });
    return this.ready;
  }

  generate(id: string, text: string, voice: string, speed: number) {
    return new Promise<{ audio: Float32Array; sampleRate: number; synthSeconds: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: "generate", id, text, voice, speed });
    });
  }
}

let client: KokoroClient | null = null;
const getClient = () => (client ??= new KokoroClient());

// ---------------------------------------------------------------------------
// Audio helpers (pure, unit-tested)
// ---------------------------------------------------------------------------

/** Trim leading/trailing silence, keeping `keepSec` of air on each side (matches synth.py). */
export function trimSilence(x: Float32Array, sr = SR, threshold = 0.01, keepSec = 0.08): Float32Array {
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < threshold) a++;
  let b = x.length - 1;
  while (b > a && Math.abs(x[b]) < threshold) b--;
  if (a >= b) return x;
  const keep = Math.round(keepSec * sr);
  return x.slice(Math.max(0, a - keep), Math.min(x.length, b + keep + 1));
}

export function peaksOf(x: Float32Array, bins = 48): number[] {
  const out: number[] = [];
  const step = Math.max(1, Math.floor(x.length / bins));
  let max = 0;
  for (let i = 0; i < bins; i++) {
    let m = 0;
    for (let j = i * step; j < Math.min(x.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(x[j]));
    out.push(m);
    max = Math.max(max, m);
  }
  return out.map((v) => (max ? Math.round((v / max) * 1000) / 1000 : 0));
}

/** Mono 16-bit PCM WAV. */
export function wavBytes(x: Float32Array, sr = SR): Uint8Array {
  const n = x.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, x[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(buf);
}

/** Respell entries from the pronunciation lexicon. IPA entries need misaki (CPU worker only). */
export function applyLexicon(text: string, lexicon: Screenplay["voice"]["lexicon"]): string {
  let out = text;
  for (const e of lexicon) {
    if (!e.say) continue;
    const re = new RegExp(`\\b${e.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    out = out.replace(re, e.say);
  }
  return out;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function srtTime(sec: number) {
  const ms = Math.round(sec * 1000);
  const p = (n: number, l = 2) => String(n).padStart(l, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor((ms % 3600000) / 60000))}:${p(Math.floor((ms % 60000) / 1000))},${p(ms % 1000, 3)}`;
}

// ---------------------------------------------------------------------------
// Production
// ---------------------------------------------------------------------------

export interface SynthJob {
  id: string;
  sceneId: string;
  panelId: string;
  lineIndex: number;
  speaker: string;
  characterId: string | null;
  kind: VoiceTrackLine["kind"];
  voice: string;
  speed: number;
  text: string;
  spokenText: string;
}

/** Every speakable line in reading order with its voice (pure, unit-tested). */
export function planLines(sp: Screenplay, available?: string[]): SynthJob[] {
  const jobs: SynthJob[] = [];
  const ok = (v: string) => !available || available.includes(v);
  for (const s of sp.scenes)
    for (const p of s.panels)
      p.dialogue.forEach((d, i) => {
        if (d.kind === "sfx" || !d.text.trim()) return;
        const c = sp.characters.find((x) => x.id === d.characterId) ?? null;
        const narr = d.kind === "caption" || !c;
        const spec = narr ? sp.voice.narrator : c!.voice;
        const voice = ok(spec.kokoroVoice) ? spec.kokoroVoice : narr ? "bm_lewis" : "af_heart";
        jobs.push({
          id: `${p.id}-d${i}`,
          sceneId: s.id,
          panelId: p.id,
          lineIndex: i,
          speaker: narr ? "Narrator" : c!.name,
          characterId: narr ? null : c!.id,
          kind: d.kind === "caption" ? "caption" : d.kind === "thought" ? "thought" : "speech",
          voice,
          speed: Math.round(Math.min(2, Math.max(0.5, spec.speed * (d.delivery?.speed ?? 1))) * 100) / 100,
          text: d.text,
          spokenText: applyLexicon(d.text, sp.voice.lexicon),
        });
      });
  return jobs;
}

export interface BrowserVoiceResult {
  track: VoiceTrack;
  /** Raw files so the caller can persist them (IndexedDB) and rebuild blob URLs later. */
  files: Record<string, Uint8Array>;
}

export async function synthesizeInBrowser(
  sp: Screenplay,
  opts: { signal?: AbortSignal; onProgress?: (p: { phase: "model" | "lines"; done: number; total: number; label?: string }) => void } = {},
): Promise<BrowserVoiceResult> {
  const support = browserVoiceSupport();
  if (!support.ok) throw new Error(support.reason);
  const c = getClient();
  const { voices, device } = await c.load((l, t) => opts.onProgress?.({ phase: "model", done: l, total: t }));
  const jobs = planLines(sp, voices);
  if (!jobs.length) throw new Error("This project has no lines to voice yet.");
  const files: Record<string, Uint8Array> = {};
  const lines: VoiceTrackLine[] = [];
  const failures: { id: string; error: string }[] = [];
  const gap = sp.voice.gapSec;
  let t = 0;
  let synthTotal = 0;
  const masterParts: Float32Array[] = [];
  for (let k = 0; k < jobs.length; k++) {
    if (opts.signal?.aborted) throw new DOMException("Voice generation cancelled.", "AbortError");
    const j = jobs[k];
    opts.onProgress?.({ phase: "lines", done: k, total: jobs.length, label: `${j.speaker}: ${j.text}` });
    try {
      const r = await c.generate(j.id, j.spokenText, j.voice, j.speed);
      const audio = trimSilence(r.audio, r.sampleRate);
      const bytes = wavBytes(audio, r.sampleRate);
      const name = `lines/${j.id}.wav`;
      files[name] = bytes;
      const durationSec = Math.round((audio.length / r.sampleRate) * 1000) / 1000;
      synthTotal += r.synthSeconds;
      lines.push({
        ...j,
        url: name,
        startSec: Math.round(t * 1000) / 1000,
        durationSec,
        peaks: peaksOf(audio),
        sha256: await sha256Hex(bytes),
        synthSeconds: Math.round(r.synthSeconds * 100) / 100,
      });
      masterParts.push(audio, new Float32Array(Math.round(gap * r.sampleRate)));
      t += durationSec + gap;
    } catch (e) {
      failures.push({ id: j.id, error: (e as Error).message });
    }
  }
  opts.onProgress?.({ phase: "lines", done: jobs.length, total: jobs.length });
  if (!lines.length) throw new Error(`No line could be voiced: ${failures[0]?.error ?? "unknown error"}`);

  const masterLen = masterParts.reduce((n, p) => n + p.length, 0);
  const master = new Float32Array(masterLen);
  let o = 0;
  for (const p of masterParts) {
    master.set(p, o);
    o += p.length;
  }
  files["master.wav"] = wavBytes(master);
  const srt = lines.map((l, i) => `${i + 1}\n${srtTime(l.startSec)} --> ${srtTime(l.startSec + l.durationSec)}\n${l.kind === "caption" ? `<i>${l.text}</i>` : `${l.speaker}: ${l.text}`}\n`).join("\n");
  files["subtitles.srt"] = new TextEncoder().encode(srt);

  const track: VoiceTrack = {
    format: "cineink-voice-track@1",
    production: sp.id,
    sampleRate: SR,
    createdAt: new Date().toISOString(),
    synthesis: {
      engine: `kokoro-js ${KOKORO_JS.version} in this browser`,
      model: `${KOKORO_JS.model} (${KOKORO_JS.dtype})`,
      revision: null,
      device: `browser-${device}`,
      cpuSeconds: Math.round(synthTotal * 10) / 10,
      note: "Synthesised on this device; nothing was uploaded. Synthetic voices, no cloning.",
    },
    lines,
    failures,
    tracks: [],
    master: { url: "master.wav", durationSec: Math.round((master.length / SR) * 1000) / 1000, sha256: await sha256Hex(files["master.wav"]) },
    srtUrl: "subtitles.srt",
    previews: {},
  };
  return { track, files };
}

/** Lines whose text changed since the track was generated (so the UI can ask to regenerate). */
export function staleLines(sp: Screenplay, track: VoiceTrack): string[] {
  const now = new Map(planLines(sp).map((j) => [j.id, j]));
  const out: string[] = [];
  for (const l of track.lines) {
    const j = now.get(l.id);
    if (!j || j.text !== l.text || j.voice !== l.voice) out.push(l.id);
  }
  for (const id of now.keys()) if (!track.lines.some((l) => l.id === id)) out.push(id);
  return out;
}
