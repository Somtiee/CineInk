"use client";
/**
 * Render-worker surface (Prompt 9). Exposes the SAME deterministic motion renderer and
 * publishing engine the Studio uses, so the local worker (Playwright + FFmpeg) exports
 * exactly what the Studio previews. Loads THE LAST LIGHTHOUSE with its cached art and the
 * saved CPU Kokoro voice track.
 */
import { useEffect, useState } from "react";
import { ScreenplaySchema, type Publication } from "@/lib/contracts";
import { cachedAsset, withCachedArt } from "@/lib/demo/cachedArt";
import { buildLastLighthouseScreenplay } from "@/lib/demo/lastLighthouse";
import { layoutBook } from "@/lib/exports/comic";
import { loadFrameAssets, voiceTrackFor } from "@/lib/motion/assets";
import { drawMotionFrame, loadImage, prepareFrame, type FrameAssets } from "@/lib/motion/draw";
import { ASPECTS, buildMotionTimeline, toSRT, type Aspect, type MotionTimeline } from "@/lib/motion/timeline";
import { buildPDF, pagePNG } from "@/lib/publisher/exporters";
import { fontsReady } from "@/lib/exports/comic";
import type { Families } from "@/lib/publisher/backends";

declare global {
  interface Window {
    cineink?: Record<string, unknown> & { ready: boolean };
  }
}

const sp = ScreenplaySchema.parse(withCachedArt(buildLastLighthouseScreenplay()));

function toB64(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

function canvasBlob(c: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), type, q));
}

function coverRect(iw: number, ih: number, W: number, H: number, fx = 0.5, fy = 0.5) {
  const s = Math.max(W / iw, H / ih);
  const dw = iw * s;
  const dh = ih * s;
  return { x: Math.min(0, Math.max(W - dw, W / 2 - fx * dw)), y: Math.min(0, Math.max(H - dh, H / 2 - fy * dh)), w: dw, h: dh };
}

async function promo(kind: "social" | "poster", fam: Families): Promise<string> {
  const [W, H] = kind === "social" ? [1200, 630] : [1080, 1350];
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const art = await loadImage(kind === "social" ? cachedAsset("env:env-lighthouse-exterior")?.url : cachedAsset("cover:front")?.url);
  ctx.fillStyle = "#131311";
  ctx.fillRect(0, 0, W, H);
  if (art) {
    const r = kind === "social" ? coverRect(art.naturalWidth, art.naturalHeight, W, H, 0.62, 0.45) : coverRect(art.naturalWidth, art.naturalHeight, W, H, 0.5, 0.5);
    ctx.drawImage(art, r.x, r.y, r.w, r.h);
  }
  ctx.textBaseline = "alphabetic";
  if (kind === "social") {
    ctx.fillStyle = "rgba(19,19,17,0.82)";
    ctx.fillRect(0, 0, W * 0.46, H);
    ctx.fillStyle = "#E9B86E";
    ctx.fillRect(W * 0.46, 0, 4, H);
    ctx.fillStyle = "#E9B86E";
    ctx.font = `600 17px ${fam.mono}`;
    ctx.fillText("A CINEINK PRODUCTION", 56, 92);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = `400 76px ${fam.display}`;
    ctx.fillText("The Last", 52, 210);
    ctx.fillText("Lighthouse", 52, 290);
    ctx.font = `400 22px ${fam.body}`;
    ctx.fillStyle = "rgba(244,239,230,0.88)";
    ["Two explorers find a lighthouse", "that shouldn't exist — and a", "village that no one mapped."].forEach((l, i) => ctx.fillText(l, 56, 360 + i * 32));
    ctx.fillStyle = "#E9B86E";
    ctx.font = `600 14px ${fam.mono}`;
    ctx.fillText("COMIC · WEBCOMIC · NARRATED MOTION COMIC", 56, H - 70);
    ctx.fillStyle = "rgba(244,239,230,0.7)";
    ctx.fillText("ART PRE-RENDERED ON VAST.AI (RTX 3090) — CACHED", 56, H - 44);
  } else {
    ctx.fillStyle = "#131311";
    ctx.fillRect(0, 0, W, H * 0.24);
    ctx.fillRect(0, H * 0.82, W, H * 0.18);
    ctx.fillStyle = "#E9B86E";
    ctx.fillRect(0, H * 0.24 - 4, W, 4);
    ctx.fillRect(0, H * 0.82, W, 4);
    ctx.textAlign = "center";
    ctx.fillStyle = "#E9B86E";
    ctx.font = `600 18px ${fam.mono}`;
    ctx.fillText("A CINEINK PRODUCTION", W / 2, 70);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = `400 104px ${fam.display}`;
    ctx.fillText("The Last Lighthouse", W / 2, 205);
    ctx.font = `400 26px ${fam.body}`;
    ctx.fillText("Nothing is ever the last of anything.", W / 2, H * 0.82 + 82);
    ctx.fillStyle = "rgba(244,239,230,0.7)";
    ctx.font = `600 15px ${fam.mono}`;
    ctx.fillText("ART PRE-RENDERED ON VAST.AI (RTX 3090) — CACHED · VOICES: KOKORO-82M (CPU)", W / 2, H * 0.82 + 140);
  }
  return toB64(await canvasBlob(c, "image/png"));
}

export function RenderClient() {
  const [state, setState] = useState("loading");

  useEffect(() => {
    let fam: Families;
    const timelines = new Map<Aspect, MotionTimeline>();
    const assets = new Map<Aspect, FrameAssets>();
    const canvases = new Map<Aspect, HTMLCanvasElement>();
    const track = voiceTrackFor(sp);

    async function prepare(aspect: Aspect) {
      if (!timelines.has(aspect)) timelines.set(aspect, buildMotionTimeline(sp, track));
      if (!assets.has(aspect)) assets.set(aspect, await loadFrameAssets(sp, aspect));
      if (!canvases.has(aspect)) {
        const c = document.createElement("canvas");
        c.width = ASPECTS[aspect].w;
        c.height = ASPECTS[aspect].h;
        canvases.set(aspect, c);
      }
      const tl = timelines.get(aspect)!;
      const a = assets.get(aspect)!;
      return {
        duration: tl.duration,
        fps: tl.fps,
        frames: Math.round(tl.duration * tl.fps),
        width: ASPECTS[aspect].w,
        height: ASPECTS[aspect].h,
        audio: tl.audio,
        subtitles: tl.subtitles,
        srt: toSRT(tl),
        shots: tl.shots.map((s) => ({ id: s.id, start: s.start, end: s.end, move: s.move, transitionIn: s.transitionIn })),
        scenes: tl.scenes,
        imagesLoaded: a.images.size,
        imagesExpected: sp.scenes.reduce((n, s) => n + s.panels.length, 0),
        clips: [...(a.clips?.keys() ?? [])],
        notes: tl.notes,
      };
    }

    async function frames(aspect: Aspect, start: number, count: number, burn: boolean, quality = 0.9): Promise<string[]> {
      const tl = timelines.get(aspect)!;
      const a = assets.get(aspect)!;
      const c = canvases.get(aspect)!;
      const ctx = c.getContext("2d")!;
      const out: string[] = [];
      for (let f = start; f < start + count; f++) {
        await prepareFrame(tl, f / tl.fps, a);
        drawMotionFrame(ctx, tl, f / tl.fps, a, { w: c.width, h: c.height, fam, burnSubtitles: burn });
        out.push(await toB64(await canvasBlob(c, "image/jpeg", quality)));
      }
      return out;
    }

    async function layout(format: Publication["format"]) {
      const { pages, errors } = await layoutBook(sp, format);
      return { count: pages.length, width: pages[0]?.width, height: pages[0]?.height, errors, pages: pages.map((p) => ({ key: p.key, kind: p.kind, number: p.number, title: p.title, issues: p.issues.length })) };
    }

    async function pagePng(format: Publication["format"], i: number) {
      const { pages, fam: f } = await layoutBook(sp, format);
      return toB64(await pagePNG(pages[i], f));
    }

    async function pdf() {
      const { pages, fam: f } = await layoutBook(sp, "print-comic");
      const bytes = await buildPDF(pages, f, "print-comic", sp.title, { encoding: "jpeg", quality: 0.92, subject: "The Last Lighthouse — an original Cineink comic" });
      return toB64(new Blob([bytes as BlobPart]));
    }

    fontsReady().then((f) => {
      fam = f;
      window.cineink = { ready: true, title: sp.title, hasVoice: Boolean(track), prepare, frames, layout, pagePng, pdf, promo: (k: "social" | "poster") => promo(k, fam) };
      setState("ready");
    });
  }, []);

  return (
    <main className="p-8 font-mono text-sm" data-state={state}>
      Cineink render worker · {sp.title} · {state}
    </main>
  );
}
