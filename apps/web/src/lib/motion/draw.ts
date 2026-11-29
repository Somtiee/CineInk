/**
 * Deterministic motion-comic frame renderer (Prompt 9). Given the timeline and a time t,
 * draws exactly one frame. No randomness, no wall-clock: frame N is identical in the
 * Motion Studio preview and in the local FFmpeg render worker.
 */
import type { Families } from "../publisher/backends";
import type { ClipDecoder } from "./clipDecoder";
import { clipTime } from "./clips";
import { cameraAt, cueAt, shotAt, type MotionShot, type MotionTimeline } from "./timeline";

type Pic = HTMLImageElement | HTMLCanvasElement | OffscreenCanvas;

export interface FrameAssets {
  /** Image per panel id for this aspect (webtoon variants are preferred for vertical). */
  images: Map<string, HTMLImageElement>;
  cover: HTMLImageElement | null;
  creditsPlate: HTMLImageElement | null;
  /** GPU living-panel clips by panel id, "opening" or "credits" (Prompt 9c). */
  clips?: Map<string, ClipDecoder>;
  /** Decoded clip frames for the frame being drawn; filled by prepareFrame(). */
  clipFrames?: Map<string, HTMLCanvasElement | OffscreenCanvas>;
}

const dims = (p: Pic): [number, number] => ("naturalWidth" in p ? [p.naturalWidth, p.naturalHeight] : [p.width, p.height]);

export interface FrameOptions {
  w: number;
  h: number;
  fam: Families;
  burnSubtitles: boolean;
}

const INK = "#131311";
const IVORY = "#F4EFE6";
const GOLD = "#E9B86E";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Cover-fit an image with a focal point and a camera transform; never reveals the frame edge. */
function drawCovered(ctx: CanvasRenderingContext2D, img: Pic, W: number, H: number, focal: { x: number; y: number }, cam: { scale: number; x: number; y: number }, alpha = 1) {
  const [iw, ih] = dims(img);
  if (!iw) return;
  const s = Math.max(W / iw, H / ih) * cam.scale;
  const dw = iw * s;
  const dh = ih * s;
  let ox = W / 2 - focal.x * dw + cam.x * W;
  let oy = H / 2 - focal.y * dh + cam.y * H;
  ox = Math.min(0, Math.max(W - dw, ox));
  oy = Math.min(0, Math.max(H - dh, oy));
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, ox, oy, dw, dh);
  ctx.globalAlpha = 1;
}

function drawShot(ctx: CanvasRenderingContext2D, shot: MotionShot, t: number, assets: FrameAssets, W: number, H: number, alpha = 1) {
  const img: Pic | undefined = assets.clipFrames?.get(shot.panelId) ?? assets.images.get(shot.panelId);
  const p = (t - shot.start) / Math.max(0.001, shot.end - shot.start);
  if (!img) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "#24231F";
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    return;
  }
  drawCovered(ctx, img, W, H, focalFor(shot, img, W, H), cameraAt(shot.move, p), alpha);
}

/**
 * Where to centre the crop. A user-set focal point always wins. Otherwise, when a portrait
 * render fills a landscape frame (only a horizontal band survives) in a medium or closer
 * shot, frame from the upper third so faces are kept — the centre would cut heads off.
 */
export function focalFor(shot: MotionShot, img: Pic | { naturalWidth: number; naturalHeight: number }, W: number, H: number): { x: number; y: number } {
  const f = shot.framing;
  const userSet = Math.abs(f.x - 0.5) > 1e-3 || Math.abs(f.y - 0.5) > 1e-3;
  if (userSet) return f;
  const [iw, ih] = dims(img as Pic);
  const imgRatio = iw / Math.max(1, ih);
  const frameRatio = W / H;
  const verticalCrop = imgRatio < frameRatio * 0.9;
  if (verticalCrop && ["medium", "close", "extreme-close", "over-shoulder", "low-angle"].includes(shot.shot)) return { x: f.x, y: 0.28 };
  return f;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

function fadeBlack(ctx: CanvasRenderingContext2D, W: number, H: number, a: number) {
  if (a <= 0) return;
  ctx.fillStyle = `rgba(19,19,17,${Math.min(1, a)})`;
  ctx.fillRect(0, 0, W, H);
}

function drawSubtitle(ctx: CanvasRenderingContext2D, tl: MotionTimeline, t: number, o: FrameOptions) {
  const cue = cueAt(tl, t);
  if (!cue) return;
  const { w: W, h: H, fam } = o;
  const vertical = H > W;
  const size = Math.round(vertical ? W * 0.046 : H * 0.036);
  ctx.font = `${cue.kind === "narration" ? "italic " : ""}500 ${size}px ${fam.body}`;
  const lines = wrapText(ctx, cue.text, W * (vertical ? 0.84 : 0.7)).slice(0, 3);
  const lh = size * 1.3;
  const label = cue.kind === "narration" ? "" : cue.speaker.toUpperCase();
  const labelSize = Math.round(size * 0.55);
  const boxH = lines.length * lh + (label ? labelSize * 1.6 : 0) + size * 0.9;
  ctx.font = `${cue.kind === "narration" ? "italic " : ""}500 ${size}px ${fam.body}`;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), label ? labelSize * label.length * 0.62 : 0);
  const boxW = textW + size * 1.4;
  const x = (W - boxW) / 2;
  const y = H - boxH - H * (vertical ? 0.14 : 0.07);
  // Fade the plate in/out over 120 ms so cues don't pop.
  const a = clamp01(Math.min((t - cue.start) / 0.12, (cue.end - t) / 0.12));
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(19,19,17,0.74)";
  const r = size * 0.35;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fill();
  let ty = y + size * 0.45;
  if (label) {
    ctx.font = `600 ${labelSize}px ${fam.mono}`;
    ctx.fillStyle = GOLD;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, W / 2, ty);
    ty += labelSize * 1.6;
  }
  ctx.font = `${cue.kind === "narration" ? "italic " : ""}500 ${size}px ${fam.body}`;
  ctx.fillStyle = IVORY;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, ty + i * lh));
  ctx.globalAlpha = 1;
}

function drawOpening(ctx: CanvasRenderingContext2D, tl: MotionTimeline, t: number, assets: FrameAssets, o: FrameOptions) {
  const { w: W, h: H, fam } = o;
  const { start, end, title, subtitle } = tl.opening;
  const p = (t - start) / (end - start);
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const openPic = assets.clipFrames?.get("opening") ?? assets.cover;
  if (openPic) drawCovered(ctx, openPic, W, H, { x: 0.5, y: 0.42 }, { scale: 1.0 + 0.05 * p, x: 0, y: 0 });
  fadeBlack(ctx, W, H, 0.5);
  const vertical = H > W;
  const titleSize = Math.round(vertical ? W * 0.12 : H * 0.12);
  const textA = clamp01(Math.min((t - 0.5) / 0.9, (end - 0.9 - t) / 0.7));
  ctx.globalAlpha = textA;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = GOLD;
  ctx.font = `600 ${Math.round(titleSize * 0.18)}px ${fam.mono}`;
  ctx.fillText("CINEINK PRESENTS", W / 2, H * 0.4);
  ctx.fillStyle = IVORY;
  ctx.font = `400 ${titleSize}px ${fam.display}`;
  const tLines = vertical ? wrapText(ctx, title, W * 0.86) : [title];
  tLines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.5 + (i - (tLines.length - 1) / 2) * titleSize * 1.05));
  ctx.fillStyle = IVORY;
  ctx.globalAlpha = textA * 0.8;
  ctx.font = `400 ${Math.round(titleSize * 0.22)}px ${fam.body}`;
  ctx.fillText(subtitle, W / 2, H * 0.5 + (tLines.length / 2) * titleSize * 1.05 + titleSize * 0.35);
  ctx.globalAlpha = 1;
  // From black at the start; to black before the first shot.
  fadeBlack(ctx, W, H, 1 - clamp01(t / 1.0));
  fadeBlack(ctx, W, H, clamp01((t - (end - 0.8)) / 0.8));
}

function drawCredits(ctx: CanvasRenderingContext2D, tl: MotionTimeline, t: number, assets: FrameAssets, o: FrameOptions) {
  const { w: W, h: H, fam } = o;
  const { start, end, lines } = tl.credits;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  const creditPic = assets.clipFrames?.get("credits") ?? assets.creditsPlate;
  if (creditPic) drawCovered(ctx, creditPic, W, H, { x: 0.5, y: 0.5 }, { scale: 1.02, x: 0, y: 0 }, 0.16);
  const vertical = H > W;
  const base = Math.round(vertical ? W * 0.034 : H * 0.03);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  // Measure every row (role label + wrapped name) first, then centre the whole block, so a
  // credit that wraps to two lines pushes the following rows down instead of overlapping them.
  const rows = lines.map((l, i) => {
    const nameSize = i === 0 ? Math.round(base * 1.5) : base;
    ctx.font = i === 0 ? `400 ${nameSize}px ${fam.display}` : `400 ${nameSize}px ${fam.body}`;
    const wrapped = wrapText(ctx, l.name, W * (vertical ? 0.84 : 0.7)).slice(0, 3);
    return { l, nameSize, wrapped, h: base * 0.95 + wrapped.length * nameSize * 1.22 + base * 0.75 };
  });
  const total = rows.reduce((n, r) => n + r.h, 0);
  let y = (H - total) / 2;
  rows.forEach((r, i) => {
    const a = clamp01((t - start - 0.4 - i * 0.22) / 0.5) * clamp01((end - t) / 0.9);
    ctx.globalAlpha = a;
    ctx.fillStyle = GOLD;
    ctx.font = `600 ${Math.round(base * 0.62)}px ${fam.mono}`;
    ctx.fillText(r.l.role.toUpperCase(), W / 2, y);
    ctx.fillStyle = IVORY;
    ctx.font = i === 0 ? `400 ${r.nameSize}px ${fam.display}` : `400 ${r.nameSize}px ${fam.body}`;
    r.wrapped.forEach((wl, j) => ctx.fillText(wl, W / 2, y + base * 0.95 + j * r.nameSize * 1.22));
    y += r.h;
  });
  ctx.globalAlpha = 1;
}

export function drawMotionFrame(ctx: CanvasRenderingContext2D, tl: MotionTimeline, t: number, assets: FrameAssets, o: FrameOptions): void {
  const { w: W, h: H } = o;
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, W, H);
  if (t < tl.opening.end) {
    drawOpening(ctx, tl, t, assets, o);
    ctx.restore();
    return;
  }
  if (t >= tl.credits.start) {
    drawCredits(ctx, tl, t, assets, o);
    ctx.restore();
    return;
  }
  const at = shotAt(tl, t);
  if (at) {
    const { shot, index } = at;
    const since = t - shot.start;
    if (shot.transitionIn === "crossfade" && since < shot.transitionSec && index > 0) {
      const prev = tl.shots[index - 1];
      // Previous shot keeps moving through the dissolve (no freeze-frame).
      drawShot(ctx, prev, prev.end + since * 0.5, assets, W, H, 1);
      drawShot(ctx, shot, t, assets, W, H, clamp01(since / shot.transitionSec));
    } else {
      drawShot(ctx, shot, t, assets, W, H, 1);
    }
    if (shot.transitionIn === "fade-in") fadeBlack(ctx, W, H, 1 - clamp01(since / shot.transitionSec));
    // Fade to black into the credits.
    if (index === tl.shots.length - 1) fadeBlack(ctx, W, H, clamp01((t - (shot.end - 1.0)) / 1.0));
  }
  if (o.burnSubtitles) drawSubtitle(ctx, tl, t, o);
  ctx.restore();
}

/** Load an image (resolves with null if it fails, so a missing file never stalls a render). */
export function loadImage(url: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Decode the clip frames needed at time t (Prompt 9c). Call and await before drawMotionFrame;
 * without clips this resolves immediately. Matches drawMotionFrame's shot/crossfade logic.
 */
export async function prepareFrame(tl: MotionTimeline, t: number, assets: FrameAssets): Promise<void> {
  if (!assets.clips?.size) return;
  const want = new Map<string, number>();
  if (t < tl.opening.end) want.set("opening", clipTime(t, tl.opening.end, assets.clips.get("opening")?.clip.seconds ?? 0));
  else if (t >= tl.credits.start) want.set("credits", clipTime(t - tl.credits.start, tl.credits.end - tl.credits.start, assets.clips.get("credits")?.clip.seconds ?? 0));
  else {
    const at = shotAt(tl, t);
    if (at) {
      const { shot, index } = at;
      const local = (s: MotionShot, time: number) => clipTime(time - s.start, s.end - s.start, assets.clips!.get(s.panelId)?.clip.seconds ?? 0);
      want.set(shot.panelId, local(shot, t));
      const since = t - shot.start;
      if (shot.transitionIn === "crossfade" && since < shot.transitionSec && index > 0) {
        const prev = tl.shots[index - 1];
        want.set(prev.panelId, local(prev, prev.end + since * 0.5));
      }
    }
  }
  assets.clipFrames ??= new Map();
  for (const k of [...assets.clipFrames.keys()]) if (!want.has(k)) assets.clipFrames.delete(k);
  await Promise.all(
    [...want].map(async ([k, ct]) => {
      const dec = assets.clips!.get(k);
      if (!dec) return;
      const f = await dec.frameAt(ct);
      if (f) assets.clipFrames!.set(k, f);
      else assets.clipFrames!.delete(k);
    }),
  );
}
