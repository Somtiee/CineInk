"use client";
/** Frame-accurate clip decoding (Prompt 9c). One static Mediabunny import shared with the exporter. */
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from "mediabunny";
import type { Clip } from "./clips";

type Frame = HTMLCanvasElement | OffscreenCanvas;
type Sink = { getCanvas: (t: number) => Promise<{ canvas: Frame } | null> };

/** A single decode that takes longer than this is treated as hung (headless Chromium under heavy CPU load). */
const DECODE_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve("timeout"), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

/** Decodes one clip on demand; resolves null (use the still) if it can't be decoded here. */
export class ClipDecoder {
  private sink: Promise<Sink | null>;
  /** Frames that fell back to the still after a hung decode (reported by the render worker). */
  fallbacks = 0;

  constructor(public readonly clip: Clip) {
    this.sink = this.open();
  }

  private open(): Promise<Sink | null> {
    return (async () => {
      try {
        if (typeof window === "undefined" || typeof VideoDecoder === "undefined") return null;
        const input = new Input({ source: new UrlSource(this.clip.url), formats: ALL_FORMATS });
        const track = await input.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) return null;
        return new CanvasSink(track, { poolSize: 2 });
      } catch {
        return null;
      }
    })();
  }

  async frameAt(sec: number): Promise<Frame | null> {
    const t = Math.min(sec, this.clip.seconds - 1 / this.clip.fps);
    // A hung decode is retried once on a fresh decoder; if that also hangs, this frame uses the still.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const sink = await withTimeout(this.sink, DECODE_TIMEOUT_MS);
        if (sink === "timeout") {
          this.sink = this.open();
          continue;
        }
        if (!sink) return null;
        const r = await withTimeout(sink.getCanvas(t), DECODE_TIMEOUT_MS);
        if (r !== "timeout") return r?.canvas ?? null;
        console.warn(`[cineink] clip decode timed out: ${this.clip.url} @ ${t.toFixed(3)} s (attempt ${attempt + 1})`);
        this.sink = this.open();
      } catch {
        return null;
      }
    }
    this.fallbacks++;
    console.warn(`[cineink] clip frame fell back to the still: ${this.clip.url} @ ${t.toFixed(3)} s`);
    return null;
  }
}
