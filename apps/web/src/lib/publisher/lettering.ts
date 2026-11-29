/**
 * Lettering engine (Prompt 6): measuring, wrapping, fitting and balloon shapes.
 * Typography is drawn by Cineink, never baked into generated artwork.
 */
import type { Character, DialogueLine, Panel } from "../contracts";
import type { FontSpec, Issue, Item, Measurer } from "./types";

// ---------------------------------------------------------------------------
// Measurement
// ---------------------------------------------------------------------------

/**
 * Deterministic width estimate used in tests and as a fallback before fonts load.
 * Per-character em widths roughly matching Comic Neue Bold / Instrument fonts.
 */
export const approxMeasure: Measurer = (text, font) => {
  let em = 0;
  for (const ch of text) {
    if (ch === " ") em += 0.28;
    else if (/[MW]/.test(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.64;
    else if (/[mw]/.test(ch)) em += 0.74;
    else if (/[il.,'!:;|]/.test(ch)) em += 0.26;
    else if (/[a-z0-9]/.test(ch)) em += 0.52;
    else em += 0.5;
  }
  const weight = font.weight >= 700 ? 1.05 : 1;
  return em * font.size * weight + Math.max(0, text.length - 1) * (font.tracking ?? 0);
};

/** Browser measurer backed by canvas + the real loaded web fonts. */
export function canvasMeasurer(families: Record<FontSpec["role"], string>): Measurer {
  const ctx = document.createElement("canvas").getContext("2d")!;
  const cache = new Map<string, number>();
  return (text, font) => {
    const key = `${font.role}|${font.size}|${font.weight}|${font.italic ? 1 : 0}|${font.tracking ?? 0}|${text}`;
    const hit = cache.get(key);
    if (hit != null) return hit;
    ctx.font = `${font.italic ? "italic " : ""}${font.weight} ${font.size}px ${families[font.role]}`;
    const w = ctx.measureText(text).width + Math.max(0, text.length - 1) * (font.tracking ?? 0);
    cache.set(key, w);
    return w;
  };
}

// ---------------------------------------------------------------------------
// Wrapping & fitting
// ---------------------------------------------------------------------------

export function wrapText(text: string, maxW: number, font: FontSpec, measure: Measurer): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const tryLine = cur ? `${cur} ${word}` : word;
    if (measure(tryLine, font) <= maxW) {
      cur = tryLine;
      continue;
    }
    if (cur) lines.push(cur);
    // Hard-break words longer than the line.
    if (measure(word, font) > maxW) {
      let piece = "";
      for (const ch of word) {
        if (measure(piece + ch + "-", font) > maxW && piece) {
          lines.push(`${piece}-`);
          piece = ch;
        } else piece += ch;
      }
      cur = piece;
    } else cur = word;
  }
  if (cur) lines.push(cur);
  return lines;
}

export interface Fitted {
  lines: string[];
  font: FontSpec;
  lineH: number;
  w: number;
  h: number;
  overflow: boolean;
}

/**
 * Find the largest size (from `size` down to `minSize`) at which `text` wraps into
 * maxW × maxH. If even minSize doesn't fit, return minSize with overflow = true —
 * callers must surface that, never silently clip.
 */
export function fitText(text: string, maxW: number, maxH: number, base: FontSpec, minSize: number, measure: Measurer, lineHeight = 1.18): Fitted {
  for (let size = base.size; size >= minSize - 0.01; size = Math.max(minSize, size * 0.94)) {
    const font = { ...base, size };
    const lines = wrapText(text, maxW, font, measure);
    const lineH = size * lineHeight;
    const w = Math.max(...lines.map((l) => measure(l, font)), 0);
    const h = lines.length * lineH;
    // Never split a word while a smaller size could still keep every word whole.
    const splitsWord = lines.some((l) => l.endsWith("-") && !text.includes(l));
    if (h <= maxH && w <= maxW + 0.5 && (!splitsWord || size === minSize)) return { lines, font, lineH, w, h, overflow: false };
    if (size === minSize) break;
  }
  const font = { ...base, size: minSize };
  const lines = wrapText(text, maxW, font, measure);
  const lineH = minSize * lineHeight;
  return { lines, font, lineH, w: Math.max(...lines.map((l) => measure(l, font)), 0), h: lines.length * lineH, overflow: true };
}

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

const f = (n: number) => Math.round(n * 10) / 10;

/** Rounded "lozenge" balloon body. */
export function balloonPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(h / 2, w / 2, Math.max(h * 0.48, 8));
  return `M${f(x + r)} ${f(y)} H${f(x + w - r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + w)} ${f(y + r)} V${f(y + h - r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + w - r)} ${f(y + h)} H${f(x + r)} A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y + h - r)} V${f(y + r)} A${f(r)} ${f(r)} 0 0 1 ${f(x + r)} ${f(y)} Z`;
}

/** Curved wedge tail from the balloon edge toward (tx, ty). */
export function tailPath(box: { x: number; y: number; w: number; h: number }, tx: number, ty: number): string {
  const cx = box.x + box.w / 2;
  const below = ty > box.y + box.h / 2;
  const edgeY = below ? box.y + box.h - Math.min(4, box.h * 0.1) : box.y + Math.min(4, box.h * 0.1);
  const baseX = Math.min(box.x + box.w - box.h * 0.6, Math.max(box.x + box.h * 0.6, cx + (tx - cx) * 0.35));
  const half = Math.max(6, Math.min(box.w * 0.09, box.h * 0.32));
  const midX = (baseX + tx) / 2;
  const midY = (edgeY + ty) / 2;
  return `M${f(baseX - half)} ${f(edgeY)} Q${f(midX - half * 0.25)} ${f(midY)} ${f(tx)} ${f(ty)} Q${f(midX + half * 0.55)} ${f(midY)} ${f(baseX + half)} ${f(edgeY)} Z`;
}

/** Scalloped cloud for thought balloons. */
export function cloudPath(x: number, y: number, w: number, h: number): string {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  const n = Math.max(9, Math.round((w + h) / Math.max(18, h * 0.42)));
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
  const bump = Math.max(5, Math.min(rx, ry) * 0.32);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 1; i <= n; i++) {
    const p = pts[i % n];
    d += ` A${f(bump)} ${f(bump)} 0 0 1 ${f(p[0])} ${f(p[1])}`;
  }
  return `${d} Z`;
}

// ---------------------------------------------------------------------------
// Placement inside a panel
// ---------------------------------------------------------------------------

export interface LetterStyle {
  base: number; // base lettering size (px)
  caps: boolean;
  ink: string;
  balloon: string;
  caption: string;
  stroke: number;
}

export interface PlacedBalloon {
  line: number;
  box: { x: number; y: number; w: number; h: number };
  tail: { x: number; y: number } | null;
}

const SPEAKER_Y: Record<string, number> = { far: 0.66, mid: 0.48, near: 0.6 };

function speakerAnchor(panel: Panel, frame: { x: number; y: number; w: number; h: number }, characterId: string | null): { x: number; y: number } {
  const ids = panel.characterIds;
  const i = characterId ? ids.indexOf(characterId) : -1;
  const region = characterId ? panel.regions?.[characterId] : undefined;
  if (region) return { x: frame.x + (region.x + region.w / 2) * frame.w, y: frame.y + (region.y + region.h * 0.3) * frame.h };
  const dist = ["establishing", "wide", "high-angle"].includes(panel.shot) ? "far" : ["close", "extreme-close"].includes(panel.shot) ? "near" : "mid";
  const slot = i >= 0 ? (i + 1) / (ids.length + 1) : 0.5;
  return { x: frame.x + slot * frame.w, y: frame.y + SPEAKER_Y[dist] * frame.h };
}

/**
 * Letter one panel. Captions stack top-left as narration boxes; speech and
 * thought balloons stack down the panel in reading order, leaning toward the
 * speaker; SFX sit bottom-right. Manual placements override the automatic ones.
 */
export function letterPanel(
  panel: Panel,
  frame: { x: number; y: number; w: number; h: number },
  cast: Character[],
  st: LetterStyle,
  measure: Measurer,
  pageKey: string,
): { items: Item[]; balloons: PlacedBalloon[]; issues: Issue[] } {
  const items: Item[] = [];
  const balloons: PlacedBalloon[] = [];
  const issues: Issue[] = [];
  const pad = Math.max(6, frame.w * 0.025);
  const inner = { x: frame.x + pad, y: frame.y + pad, w: frame.w - 2 * pad, h: frame.h - 2 * pad };
  const narrow = frame.w < frame.h * 0.75;
  const maxBalloonW = inner.w * (narrow ? 0.92 : 0.6);
  const maxBalloonH = inner.h * 0.42;
  const minSize = st.base * 0.72;
  let cursorY = inner.y;
  let leftCol = true;
  let usedH = 0;

  panel.dialogue.forEach((line, i) => {
    const text = st.caps && line.kind !== "sfx" ? line.text.toUpperCase() : line.text;
    if (line.kind === "sfx") {
      const font: FontSpec = { role: "display", size: st.base * 2.4, weight: 400, tracking: st.base * 0.05 };
      const fit = fitText(text.toUpperCase(), inner.w * 0.7, inner.h * 0.3, font, st.base * 1.2, measure, 1);
      const x = line.placement ? frame.x + line.placement.x * frame.w : inner.x + inner.w - fit.w / 2 - pad;
      const y = line.placement ? frame.y + line.placement.y * frame.h : inner.y + inner.h - fit.h * 0.4;
      fit.lines.forEach((l, k) =>
        items.push({ t: "text", x, y: y + k * fit.lineH, text: l, font: fit.font, fill: "#E9B86E", stroke: st.ink, sw: fit.font.size * 0.09, anchor: "middle", rotate: { deg: -8, cx: x, cy: y } }),
      );
      balloons.push({ line: i, box: { x: x - fit.w / 2, y: y - fit.font.size, w: fit.w, h: fit.h }, tail: null });
      return;
    }

    const isCaption = line.kind === "caption" || line.characterId == null;
    const font: FontSpec = { role: "letter", size: st.base, weight: 700 };
    const padX = st.base * (isCaption ? 0.6 : 0.95);
    const padY = st.base * (isCaption ? 0.45 : 0.6);
    // A hand-placed balloon sits beside something (usually a face), so it wraps narrower.
    const maxW = line.placement && !isCaption ? inner.w * (narrow ? 0.8 : 0.58) : maxBalloonW;
    const fit = fitText(text, maxW - 2 * padX, maxBalloonH - 2 * padY, font, minSize, measure);
    const bw = fit.w + 2 * padX;
    const bh = fit.h + 2 * padY;
    if (fit.overflow) issues.push({ severity: "error", pageKey, panelId: panel.id, message: `Line ${i + 1} doesn't fit even at the minimum lettering size. Shorten it or give the panel more room.` });

    let bx: number;
    let by: number;
    if (line.placement) {
      bx = frame.x + line.placement.x * frame.w - bw / 2;
      by = frame.y + line.placement.y * frame.h - bh / 2;
    } else if (isCaption) {
      bx = inner.x;
      by = cursorY;
    } else {
      const sp = speakerAnchor(panel, frame, line.characterId);
      const preferLeft = sp.x < frame.x + frame.w / 2;
      leftCol = panel.characterIds.length > 1 ? preferLeft : leftCol;
      bx = leftCol ? inner.x + inner.w * 0.02 : inner.x + inner.w - bw - inner.w * 0.02;
      bx = Math.min(Math.max(bx, inner.x), inner.x + inner.w - bw);
      by = cursorY;
      leftCol = !leftCol;
    }
    // Clamp inside the panel.
    bx = Math.min(Math.max(bx, frame.x + 2), frame.x + frame.w - bw - 2);
    by = Math.min(Math.max(by, frame.y + 2), frame.y + frame.h - bh - 2);
    const box = { x: bx, y: by, w: bw, h: bh };

    let tail: { x: number; y: number } | null = null;
    if (isCaption) {
      items.push({ t: "rect", x: bx, y: by, w: bw, h: bh, fill: st.caption, stroke: st.ink, sw: st.stroke });
    } else {
      const sp = line.placement ? { x: frame.x + line.placement.tailX * frame.w, y: frame.y + line.placement.tailY * frame.h } : speakerAnchor(panel, frame, line.characterId);
      // Keep tails short and pointing at (not onto) the speaker.
      const cx = bx + bw / 2;
      const cy = by + bh;
      const dx = sp.x - cx;
      const dy = sp.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      const maxLen = Math.max(bh * 0.9, frame.h * 0.16);
      const k = Math.min(1, maxLen / len);
      tail = { x: cx + dx * k, y: cy + dy * Math.max(k, dy < 0 ? k : k) };
      tail.x = Math.min(Math.max(tail.x, frame.x + 4), frame.x + frame.w - 4);
      tail.y = Math.min(Math.max(tail.y, frame.y + 4), frame.y + frame.h - 4);
      if (line.kind === "thought") {
        items.push({ t: "path", d: cloudPath(bx, by, bw, bh), fill: st.balloon, stroke: st.ink, sw: st.stroke });
        const steps = [0.35, 0.65, 0.9];
        steps.forEach((s, k2) => {
          const r = st.base * (0.32 - k2 * 0.08);
          const px = cx + (tail!.x - cx) * s;
          const py = cy + (tail!.y - cy) * s;
          items.push({ t: "path", d: `M${f(px - r)} ${f(py)} a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`, fill: st.balloon, stroke: st.ink, sw: st.stroke * 0.8 });
        });
      } else {
        // Tail first, then body on top, then a seam cover so the join reads as one shape.
        items.push({ t: "path", d: tailPath(box, tail.x, tail.y), fill: st.balloon, stroke: st.ink, sw: st.stroke, join: "round" });
        items.push({ t: "path", d: balloonPath(bx, by, bw, bh), fill: st.balloon, stroke: st.ink, sw: st.stroke });
        items.push({ t: "path", d: tailPath({ x: bx, y: by + st.stroke, w: bw, h: bh - 2 * st.stroke }, tail.x, tail.y).replace(/Z$/, ""), fill: st.balloon, opacity: 1 });
      }
    }

    const textX = isCaption ? bx + padX : bx + bw / 2;
    const top = by + padY + fit.font.size * 0.86;
    fit.lines.forEach((l, k) => items.push({ t: "text", x: textX, y: top + k * fit.lineH, text: l, font: fit.font, fill: st.ink, anchor: isCaption ? "start" : "middle" }));
    balloons.push({ line: i, box, tail });

    if (!line.placement) cursorY = by + bh + st.base * 0.45;
    usedH += bh;
  });

  if (usedH > frame.h * 0.62) issues.push({ severity: "warn", pageKey, panelId: panel.id, message: "Lettering covers more than 60% of the panel — consider splitting the dialogue across panels." });
  return { items, balloons, issues };
}

export function speakerName(line: DialogueLine, cast: Character[]): string {
  return cast.find((c) => c.id === line.characterId)?.name ?? "Narration";
}
