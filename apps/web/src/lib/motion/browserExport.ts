"use client";
/**
 * In-browser video export (Prompt 9b). Renders the motion timeline frame by frame on the
 * visitor's own device and encodes a real MP4 with WebCodecs (H.264 + AAC where the
 * browser has them) via Mediabunny (MPL-2.0, used unmodified). Nothing is uploaded and
 * no server or GPU is involved. Frames come from the same deterministic renderer the
 * local FFmpeg worker uses, so the result matches the pre-rendered flagship films.
 */
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type VideoCodec,
} from "mediabunny";
import type { Families } from "../publisher/backends";
import { renderMix } from "./audio";
import { drawMotionFrame, prepareFrame, type FrameAssets } from "./draw";
import type { MotionTimeline } from "./timeline";

export interface VideoExportResult {
  blob: Blob;
  container: "mp4" | "webm";
  videoCodec: VideoCodec;
  audioCodec: AudioCodec | null;
  width: number;
  height: number;
  frames: number;
  seconds: number;
  encodeSeconds: number;
  notes: string[];
}

export interface VideoExportSupport {
  ok: boolean;
  reason?: string;
}

/** Whether this browser can encode video at all (WebCodecs). */
export function videoExportSupport(): VideoExportSupport {
  if (typeof window === "undefined") return { ok: false, reason: "Not in a browser." };
  if (typeof VideoEncoder === "undefined")
    return { ok: false, reason: "This browser can't encode video (needs WebCodecs: Chrome or Edge 94+, Safari 16.4+, Firefox 130+ on desktop)." };
  return { ok: true };
}

const MIME: Record<string, string> = { mp4: "video/mp4", webm: "video/webm" };

export async function exportMotionVideo(
  tl: MotionTimeline,
  assets: FrameAssets,
  opts: {
    width: number;
    height: number;
    fam: Families;
    burnSubtitles: boolean;
    title: string;
    signal?: AbortSignal;
    onProgress?: (p: { phase: "audio" | "video" | "finalizing"; done: number; total: number }) => void;
  },
): Promise<VideoExportResult> {
  const support = videoExportSupport();
  if (!support.ok) throw new Error(support.reason);
  const t0 = performance.now();
  const { width: W, height: H } = opts;
  const notes: string[] = [];

  // Prefer H.264 in MP4 (plays everywhere); fall back to VP9/AV1, then to WebM.
  let container: "mp4" | "webm" = "mp4";
  let videoCodec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H });
  if (!videoCodec) {
    container = "webm";
    videoCodec = await getFirstEncodableVideoCodec(["vp9", "vp8", "av1"], { width: W, height: H });
  }
  if (!videoCodec) throw new Error(`This browser has no video encoder for ${W}×${H}.`);
  if (videoCodec !== "avc") notes.push(`H.264 isn't available here; encoded ${videoCodec.toUpperCase()} instead.`);

  const audioCodec = tl.audio.length
    ? await getFirstEncodableAudioCodec(container === "mp4" ? ["aac", "opus"] : ["opus"], { numberOfChannels: 2, sampleRate: 48000 })
    : null;
  if (tl.audio.length && !audioCodec) notes.push("This browser has no audio encoder; the video is silent. Use the WAV export for the soundtrack.");

  // 1. Audio mix first (offline, deterministic).
  let mix: AudioBuffer | null = null;
  if (audioCodec) {
    opts.onProgress?.({ phase: "audio", done: 0, total: 1 });
    const r = await renderMix(tl);
    mix = r.buffer;
    if (r.missing.length) notes.push(`${r.missing.length} audio file(s) could not be loaded and are missing from the mix.`);
  }
  if (opts.signal?.aborted) throw new DOMException("Export cancelled.", "AbortError");

  // 2. Encoder pipeline.
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const output = new Output({
    format: container === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec: videoCodec, quality: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(video, { frameRate: tl.fps });
  const audio = audioCodec ? new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);
  output.setMetadataTags({
    title: opts.title,
    comment: "Cineink motion comic: illustrated stills with camera moves, not character animation. Rendered in the browser.",
  });
  await output.start();

  const abort = async () => {
    try {
      await output.cancel();
    } catch {
      /* already closed */
    }
    throw new DOMException("Export cancelled.", "AbortError");
  };

  try {
    if (audio && mix) await audio.add(mix);
    const frames = Math.round(tl.duration * tl.fps);
    let lastYield = performance.now();
    for (let f = 0; f < frames; f++) {
      if (opts.signal?.aborted) await abort();
      await prepareFrame(tl, f / tl.fps, assets);
      drawMotionFrame(ctx, tl, f / tl.fps, assets, { w: W, h: H, fam: opts.fam, burnSubtitles: opts.burnSubtitles });
      await video.add(f / tl.fps, 1 / tl.fps);
      if (f % 15 === 0) opts.onProgress?.({ phase: "video", done: f, total: frames });
      // Keep the page responsive on slower machines.
      if (performance.now() - lastYield > 50) {
        await new Promise((r) => setTimeout(r, 0));
        lastYield = performance.now();
      }
    }
    opts.onProgress?.({ phase: "finalizing", done: frames, total: frames });
    await output.finalize();
    const buf = (output.target as BufferTarget).buffer;
    if (!buf) throw new Error("The encoder produced no data.");
    return {
      blob: new Blob([buf], { type: MIME[container] }),
      container,
      videoCodec,
      audioCodec,
      width: W,
      height: H,
      frames,
      seconds: tl.duration,
      encodeSeconds: (performance.now() - t0) / 1000,
      notes,
    };
  } catch (e) {
    if (output.state !== "canceled" && output.state !== "finalized") {
      try {
        await output.cancel();
      } catch {
        /* ignore */
      }
    }
    throw e;
  }
}
