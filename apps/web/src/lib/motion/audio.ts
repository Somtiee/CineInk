/**
 * Motion audio (Prompt 9): schedules the timeline's narration, dialogue, ambience and
 * music with the Web Audio API, and renders the same mix offline to a WAV file in the
 * browser. Uses only the saved Kokoro WAVs and the original procedural beds.
 */
import type { AudioClip, MotionTimeline } from "./timeline";

const cache = new Map<string, Promise<AudioBuffer | null>>();

export function loadBuffer(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  const key = `${ctx.sampleRate}|${url}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
        .then((b) => ctx.decodeAudioData(b))
        .catch(() => null),
    );
  }
  return cache.get(key)!;
}

const dbToGain = (db: number) => Math.pow(10, db / 20);

/** Schedule every clip that is still audible at `from`; returns the sources so they can be stopped. */
export function scheduleClips(ctx: BaseAudioContext, dest: AudioNode, clips: AudioClip[], buffers: Map<string, AudioBuffer>, from: number, when: number): AudioBufferSourceNode[] {
  const sources: AudioBufferSourceNode[] = [];
  for (const c of clips) {
    const buf = buffers.get(c.url);
    if (!buf) continue;
    const end = c.start + c.duration;
    if (end <= from) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Beds shorter than the program loop seamlessly.
    if ((c.kind === "bed" || c.kind === "music") && buf.duration < c.duration) src.loop = true;
    const g = ctx.createGain();
    const base = dbToGain(c.gainDb);
    const offset = Math.max(0, from - c.start);
    const startAt = when + Math.max(0, c.start - from);
    const playFor = end - Math.max(from, c.start);
    g.gain.setValueAtTime(base, startAt);
    if (c.fadeIn > 0 && offset < c.fadeIn) {
      g.gain.setValueAtTime(base * (offset / c.fadeIn), startAt);
      g.gain.linearRampToValueAtTime(base, startAt + (c.fadeIn - offset));
    }
    if (c.fadeOut > 0) {
      const fadeStart = startAt + Math.max(0, playFor - c.fadeOut);
      g.gain.setValueAtTime(base, fadeStart);
      g.gain.linearRampToValueAtTime(0.0001, startAt + playFor);
    }
    src.connect(g).connect(dest);
    src.start(startAt, src.loop ? offset % buf.duration : offset, src.loop ? undefined : Math.max(0, Math.min(buf.duration - offset, playFor)));
    if (src.loop) src.stop(startAt + playFor);
    sources.push(src);
  }
  return sources;
}

export async function loadTimelineBuffers(ctx: BaseAudioContext, tl: MotionTimeline): Promise<{ buffers: Map<string, AudioBuffer>; missing: string[] }> {
  const urls = [...new Set(tl.audio.map((a) => a.url))];
  const loaded = await Promise.all(urls.map((u) => loadBuffer(ctx, u)));
  const buffers = new Map<string, AudioBuffer>();
  const missing: string[] = [];
  urls.forEach((u, i) => (loaded[i] ? buffers.set(u, loaded[i]!) : missing.push(u)));
  return { buffers, missing };
}

/** Render the full program mix offline (deterministic): 48 kHz stereo AudioBuffer. */
export async function renderMix(tl: MotionTimeline, opts: { sampleRate?: number; kinds?: AudioClip["kind"][] } = {}): Promise<{ buffer: AudioBuffer; missing: string[] }> {
  const sampleRate = opts.sampleRate ?? 48000;
  const clips = opts.kinds ? tl.audio.filter((a) => opts.kinds!.includes(a.kind)) : tl.audio;
  const ctx = new OfflineAudioContext(2, Math.ceil(tl.duration * sampleRate), sampleRate);
  const { buffers, missing } = await loadTimelineBuffers(ctx, { ...tl, audio: clips });
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  scheduleClips(ctx, master, clips, buffers, 0, 0);
  return { buffer: await ctx.startRendering(), missing };
}

/** The same mix as a 16-bit PCM WAV. */
export async function renderMixWav(tl: MotionTimeline, opts: { sampleRate?: number; kinds?: AudioClip["kind"][] } = {}): Promise<{ blob: Blob; missing: string[]; seconds: number }> {
  const { buffer, missing } = await renderMix(tl, opts);
  return { blob: encodeWav(buffer), missing, seconds: buffer.duration };
}

/** 16-bit PCM WAV encoder (interleaved). */
export function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const bytes = 44 + n * ch * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const w = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  w(8, "WAVE");
  w(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, buf.sampleRate, true);
  view.setUint32(28, buf.sampleRate * ch * 2, true);
  view.setUint16(32, ch * 2, true);
  view.setUint16(34, 16, true);
  w(36, "data");
  view.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  return new Blob([view.buffer], { type: "audio/wav" });
}
