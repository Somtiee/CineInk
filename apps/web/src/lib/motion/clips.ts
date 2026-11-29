/**
 * Living-panel clips (Prompt 9c). Short image-to-video clips made on the rented GPU
 * (Wan2.2-TI2V-5B, Apache-2.0) from the accepted panel art, human-reviewed, then shipped as
 * VP9 WebM in /media/flagship/clips. Only environment-led shots get clips; characters'
 * close-ups stay as stills. This is still a motion comic, not character animation.
 *
 * Decoding is frame-accurate (Mediabunny CanvasSink), so the preview, the in-browser MP4
 * export and the local FFmpeg worker all show the same frame at the same time. If a
 * browser can't decode a clip, the shot silently falls back to its still.
 */
import { z } from "zod";
import manifest from "../../../public/media/flagship/clips/clips.json";

export const ClipSchema = z.object({
  url: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  fps: z.number(),
  frames: z.number().int(),
  seconds: z.number().positive(),
  sha256: z.string(),
  model: z.string(),
  gpu: z.string(),
  gpuSeconds: z.number().nonnegative(),
  seed: z.number().int(),
  steps: z.number().int(),
  source: z.string(),
  prompt: z.string(),
});
export type Clip = z.infer<typeof ClipSchema>;

const ManifestSchema = z.object({ format: z.literal("cineink-clips@1"), clips: z.record(z.string(), ClipSchema) });

const parsed = ManifestSchema.safeParse(manifest);
export const FLAGSHIP_CLIPS: Record<string, Clip> = parsed.success ? parsed.data.clips : {};

/** Clip keys: a panel suffix ("s1-p1"), "opening-16:9", "opening-9:16" or "credits". */
export function panelClipKey(panelId: string): string | null {
  const m = /^proj-the-last-lighthouse-.*-(s\d+-p\d+)$/.exec(panelId);
  return m ? m[1] : null;
}

/**
 * Map time inside a shot to time inside its clip. Clips are ~4 s; shots run 3–8 s. Play at
 * natural speed, slowing down to at most 0.6× when a shot is longer; beyond that, ping-pong
 * (environmental motion such as water and clouds reads naturally in reverse).
 */
export function clipTime(local: number, shotDur: number, clipSec: number, fps = 24): number {
  const end = Math.max(0, clipSec - 1 / fps);
  if (end <= 0) return 0;
  const rate = Math.min(1, Math.max(0.6, end / Math.max(0.001, shotDur)));
  const x = Math.max(0, local) * rate;
  const m = x % (2 * end);
  return m <= end ? m : 2 * end - m;
}
