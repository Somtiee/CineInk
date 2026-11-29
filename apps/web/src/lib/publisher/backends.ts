/**
 * Renderers for the display list. SVG for screen and vector export; canvas for
 * PNG and PDF. Both consume the same positioned items, so lettering matches.
 */
import type { FontRole, Item, RenderedPage } from "./types";

export type Families = Record<FontRole, string>;

export const FALLBACK_FAMILIES: Families = {
  letter: '"Comic Neue", "Comic Sans MS", cursive',
  display: '"Instrument Serif", Georgia, serif',
  body: '"Instrument Sans", system-ui, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

/** Resolve the next/font families from CSS variables (browser only). */
export function resolveFamilies(): Families {
  if (typeof document === "undefined") return FALLBACK_FAMILIES;
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, d: string) => cs.getPropertyValue(name).trim() || d;
  return {
    letter: v("--font-comic", FALLBACK_FAMILIES.letter),
    display: v("--font-serif", FALLBACK_FAMILIES.display),
    body: v("--font-body", FALLBACK_FAMILIES.body),
    mono: v("--font-code", FALLBACK_FAMILIES.mono),
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => Math.round(v * 100) / 100;

export function pageToSVG(page: RenderedPage, fam: Families, opts: { idPrefix?: string; standalone?: boolean } = {}): string {
  const id = opts.idPrefix ?? page.key.replace(/[^a-z0-9]/gi, "");
  const defs: string[] = [];
  const body: string[] = [];
  let clip = 0;
  for (const it of page.items) {
    switch (it.t) {
      case "rect":
        body.push(
          `<rect x="${n(it.x)}" y="${n(it.y)}" width="${n(it.w)}" height="${n(it.h)}"${it.r ? ` rx="${n(it.r)}"` : ""} fill="${it.fill ?? "none"}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.sw ?? 1)}"` : ""}${it.opacity != null ? ` opacity="${it.opacity}"` : ""}/>`,
        );
        break;
      case "path":
        body.push(
          `<path d="${it.d}" fill="${it.fill ?? "none"}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.sw ?? 1)}" stroke-linejoin="${it.join ?? "round"}"` : ""}${it.opacity != null ? ` opacity="${it.opacity}"` : ""}/>`,
        );
        break;
      case "image": {
        const cid = `${id}c${clip++}`;
        defs.push(`<clipPath id="${cid}"><rect x="${n(it.frame.x)}" y="${n(it.frame.y)}" width="${n(it.frame.w)}" height="${n(it.frame.h)}"/></clipPath>`);
        body.push(
          `<image href="${esc(it.href)}" x="${n(it.dest.x)}" y="${n(it.dest.y)}" width="${n(it.dest.w)}" height="${n(it.dest.h)}" preserveAspectRatio="none" clip-path="url(#${cid})"><title>${esc(it.alt)}</title></image>`,
        );
        break;
      }
      case "text": {
        const fontAttr = `font-family="${esc(fam[it.font.role])}" font-size="${n(it.font.size)}" font-weight="${it.font.weight}"${it.font.italic ? ' font-style="italic"' : ""}${it.font.tracking ? ` letter-spacing="${n(it.font.tracking)}"` : ""}`;
        const stroke = it.stroke ? ` stroke="${it.stroke}" stroke-width="${n(it.sw ?? 1)}" paint-order="stroke" stroke-linejoin="round"` : "";
        const rot = it.rotate ? ` transform="rotate(${it.rotate.deg} ${n(it.rotate.cx)} ${n(it.rotate.cy)})"` : "";
        body.push(`<text x="${n(it.x)}" y="${n(it.y)}" ${fontAttr} fill="${it.fill}" text-anchor="${it.anchor ?? "start"}"${stroke}${rot}${it.opacity != null ? ` opacity="${it.opacity}"` : ""}>${esc(it.text)}</text>`);
        break;
      }
    }
  }
  const head = opts.standalone ? `<?xml version="1.0" encoding="UTF-8"?>\n` : "";
  return `${head}<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}" role="img" aria-label="${esc(page.title || page.kind)}"><defs>${defs.join("")}</defs>${body.join("")}</svg>`;
}

/** Load every image a page needs (browser). */
export async function loadImages(page: RenderedPage): Promise<Map<string, HTMLImageElement>> {
  const map = new Map<string, HTMLImageElement>();
  await Promise.all(
    page.items
      .filter((i): i is Extract<Item, { t: "image" }> => i.t === "image")
      .map(async (i) => {
        if (map.has(i.href)) return;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = i.href;
        try {
          await img.decode();
          map.set(i.href, img);
        } catch {
          /* missing art renders as the frame's backing colour */
        }
      }),
  );
  return map;
}

export function drawPage(ctx: CanvasRenderingContext2D, page: RenderedPage, fam: Families, images: Map<string, HTMLImageElement>, scale = 1): void {
  ctx.save();
  ctx.scale(scale, scale);
  for (const it of page.items) {
    ctx.save();
    if ("opacity" in it && it.opacity != null) ctx.globalAlpha = it.opacity;
    switch (it.t) {
      case "rect": {
        if (it.fill) {
          ctx.fillStyle = it.fill;
          ctx.fillRect(it.x, it.y, it.w, it.h);
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke;
          ctx.lineWidth = it.sw ?? 1;
          ctx.strokeRect(it.x, it.y, it.w, it.h);
        }
        break;
      }
      case "path": {
        const p = new Path2D(it.d);
        if (it.fill) {
          ctx.fillStyle = it.fill;
          ctx.fill(p);
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke;
          ctx.lineWidth = it.sw ?? 1;
          ctx.lineJoin = it.join ?? "round";
          ctx.stroke(p);
        }
        break;
      }
      case "image": {
        const img = images.get(it.href);
        if (!img) break;
        ctx.beginPath();
        ctx.rect(it.frame.x, it.frame.y, it.frame.w, it.frame.h);
        ctx.clip();
        ctx.drawImage(img, it.dest.x, it.dest.y, it.dest.w, it.dest.h);
        break;
      }
      case "text": {
        ctx.font = `${it.font.italic ? "italic " : ""}${it.font.weight} ${it.font.size}px ${fam[it.font.role]}`;
        if ("letterSpacing" in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${it.font.tracking ?? 0}px`;
        ctx.textAlign = it.anchor === "middle" ? "center" : it.anchor === "end" ? "right" : "left";
        ctx.textBaseline = "alphabetic";
        if (it.rotate) {
          ctx.translate(it.rotate.cx, it.rotate.cy);
          ctx.rotate((it.rotate.deg * Math.PI) / 180);
          ctx.translate(-it.rotate.cx, -it.rotate.cy);
        }
        if (it.stroke) {
          ctx.strokeStyle = it.stroke;
          ctx.lineWidth = (it.sw ?? 1) * 2;
          ctx.lineJoin = "round";
          ctx.strokeText(it.text, it.x, it.y);
        }
        ctx.fillStyle = it.fill;
        ctx.fillText(it.text, it.x, it.y);
        break;
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

export async function pageToCanvas(page: RenderedPage, fam: Families, scale = 1): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const ctx = canvas.getContext("2d")!;
  drawPage(ctx, page, fam, await loadImages(page), scale);
  return canvas;
}
