/**
 * Clearly-labelled reference FIXTURES. Until real SDXL inference runs on the
 * Vast worker, the demo provider returns these code-drawn SVG plates for
 * turnaround / expression / pose / outfit requests. Provenance is always
 * source "procedural", provider "cineink-fixture" — never presented as AI output.
 * No lettering is drawn into the image (same rule as real renders).
 */
import type { AssetRef, Character, ReferenceKind } from "../contracts";
import { hashString, mulberry32 } from "./util";

const BG = "#ECE8E1";
const INK = "#1B1A17";

function grid(w: number, h: number): string {
  let g = "";
  for (let x = 0; x <= w; x += 64) g += `<line x1="${x}" y1="0" x2="${x}" y2="${h}"/>`;
  for (let y = 0; y <= h; y += 64) g += `<line x1="0" y1="${y}" x2="${w}" y2="${y}"/>`;
  return `<g stroke="${INK}" stroke-opacity=".06">${g}</g>`;
}

function colors(c: Character, outfitKey: string | null) {
  const p = c.dna.palette;
  const coat = outfitKey ? `hsl(${hashString(outfitKey) % 360} 32% 38%)` : p[0];
  return { coat, accent: p[1] ?? "#E9B86E", hair: p[2] ?? "#3A2A22", skin: p[3] ?? "#F2E6D8" };
}

function humanFigure(cx: number, ground: number, s: number, col: ReturnType<typeof colors>, view: "front" | "three-quarter" | "back", pose = "standing"): string {
  const h = 420 * s;
  const w = view === "three-quarter" ? 86 * s : 110 * s;
  const top = ground - h;
  const headR = 44 * s;
  const headY = top + headR;
  const kneel = /kneel/.test(pose);
  const walk = /walk/.test(pose);
  const crossed = /cross/.test(pose);
  const reach = /reach|point/.test(pose);
  const lookBack = /back over|look/.test(pose);
  const bodyTop = headY + headR * 0.9;
  const hip = kneel ? ground - h * 0.32 : ground - h * 0.45;
  const legs = kneel
    ? `<path d="M${cx - w * 0.25} ${hip} L${cx - w * 0.55} ${ground - 20 * s} L${cx - w * 0.1} ${ground}" stroke="${INK}" stroke-width="${16 * s}" fill="none" stroke-linecap="round"/><path d="M${cx + w * 0.2} ${hip} L${cx + w * 0.45} ${ground}" stroke="${INK}" stroke-width="${16 * s}" fill="none" stroke-linecap="round"/>`
    : `<path d="M${cx - w * 0.2} ${hip} L${cx - w * (walk ? 0.55 : 0.22)} ${ground}" stroke="${INK}" stroke-width="${16 * s}" stroke-linecap="round"/><path d="M${cx + w * 0.2} ${hip} L${cx + w * (walk ? 0.5 : 0.22)} ${ground}" stroke="${INK}" stroke-width="${16 * s}" stroke-linecap="round"/>`;
  const arms = crossed
    ? `<path d="M${cx - w * 0.45} ${bodyTop + 70 * s} L${cx + w * 0.45} ${bodyTop + 90 * s} M${cx + w * 0.45} ${bodyTop + 70 * s} L${cx - w * 0.45} ${bodyTop + 90 * s}" stroke="${col.accent}" stroke-width="${18 * s}" stroke-linecap="round"/>`
    : reach
      ? `<path d="M${cx + w * 0.4} ${bodyTop + 30 * s} L${cx + w * 1.4} ${bodyTop - 10 * s}" stroke="${col.accent}" stroke-width="${18 * s}" stroke-linecap="round"/><path d="M${cx - w * 0.45} ${bodyTop + 30 * s} L${cx - w * 0.6} ${hip}" stroke="${col.accent}" stroke-width="${18 * s}" stroke-linecap="round"/>`
      : `<path d="M${cx - w * 0.5} ${bodyTop + 20 * s} L${cx - w * 0.62} ${hip + 10 * s} M${cx + w * 0.5} ${bodyTop + 20 * s} L${cx + w * 0.62} ${hip + 10 * s}" stroke="${col.accent}" stroke-width="${18 * s}" stroke-linecap="round"/>`;
  const coat = `<path d="M${cx - w * 0.5} ${bodyTop} Q${cx} ${bodyTop - 18 * s} ${cx + w * 0.5} ${bodyTop} L${cx + w * 0.62} ${hip + 40 * s} L${cx - w * 0.62} ${hip + 40 * s} Z" fill="${col.coat}" stroke="${INK}" stroke-width="${4 * s}"/>`;
  const headX = cx + (lookBack ? -14 * s : 0);
  const face =
    view === "back"
      ? `<circle cx="${headX}" cy="${headY}" r="${headR}" fill="${col.hair}" stroke="${INK}" stroke-width="${4 * s}"/>`
      : `<circle cx="${headX}" cy="${headY}" r="${headR}" fill="${col.skin}" stroke="${INK}" stroke-width="${4 * s}"/><path d="M${headX - headR} ${headY - 4 * s} Q${headX} ${headY - headR * 1.6} ${headX + headR} ${headY - 4 * s} Q${headX} ${headY - headR * 0.6} ${headX - headR} ${headY - 4 * s} Z" fill="${col.hair}"/>`;
  return `<g>${legs}${coat}${arms}${face}</g>`;
}

function creatureFigure(cx: number, ground: number, s: number, col: ReturnType<typeof colors>): string {
  return `<g><ellipse cx="${cx}" cy="${ground - 80 * s}" rx="${120 * s}" ry="${70 * s}" fill="${col.coat}" stroke="${INK}" stroke-width="${4 * s}"/><circle cx="${cx + 110 * s}" cy="${ground - 150 * s}" r="${48 * s}" fill="${col.accent}" stroke="${INK}" stroke-width="${4 * s}"/><path d="M${cx + 90 * s} ${ground - 190 * s} l${10 * s} ${-50 * s} l${24 * s} ${44 * s} Z M${cx + 128 * s} ${ground - 190 * s} l${14 * s} ${-48 * s} l${18 * s} ${46 * s} Z" fill="${col.accent}" stroke="${INK}" stroke-width="${3 * s}"/><path d="M${cx - 110 * s} ${ground - 90 * s} q${-90 * s} ${-30 * s} ${-60 * s} ${-140 * s}" stroke="${col.hair}" stroke-width="${26 * s}" fill="none" stroke-linecap="round"/></g>`;
}

function face(cx: number, cy: number, r: number, col: ReturnType<typeof colors>, label: string): string {
  const l = label.toLowerCase();
  const eyeY = cy - r * 0.08;
  const ex = r * 0.36;
  let eyes = `<circle cx="${cx - ex}" cy="${eyeY}" r="${r * 0.07}" fill="${INK}"/><circle cx="${cx + ex}" cy="${eyeY}" r="${r * 0.07}" fill="${INK}"/>`;
  let brows = `<path d="M${cx - ex - r * 0.14} ${eyeY - r * 0.2} h${r * 0.28} M${cx + ex - r * 0.14} ${eyeY - r * 0.2} h${r * 0.28}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
  let mouth = `<path d="M${cx - r * 0.2} ${cy + r * 0.4} h${r * 0.4}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
  if (/joy|smil|happy/.test(l)) {
    eyes = `<path d="M${cx - ex - r * 0.1} ${eyeY} q${r * 0.1} ${-r * 0.12} ${r * 0.2} 0 M${cx + ex - r * 0.1} ${eyeY} q${r * 0.1} ${-r * 0.12} ${r * 0.2} 0" stroke="${INK}" stroke-width="${r * 0.05}" fill="none"/>`;
    mouth = `<path d="M${cx - r * 0.28} ${cy + r * 0.32} q${r * 0.28} ${r * 0.3} ${r * 0.56} 0" stroke="${INK}" stroke-width="${r * 0.05}" fill="none"/>`;
  } else if (/determin|intense/.test(l)) {
    brows = `<path d="M${cx - ex - r * 0.16} ${eyeY - r * 0.26} l${r * 0.3} ${r * 0.1} M${cx + ex + r * 0.16} ${eyeY - r * 0.26} l${-r * 0.3} ${r * 0.1}" stroke="${INK}" stroke-width="${r * 0.06}" stroke-linecap="round"/>`;
  } else if (/wary|alert/.test(l)) {
    brows = `<path d="M${cx - ex - r * 0.14} ${eyeY - r * 0.3} h${r * 0.28} M${cx + ex - r * 0.14} ${eyeY - r * 0.2} h${r * 0.28}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
    mouth = `<path d="M${cx - r * 0.1} ${cy + r * 0.4} h${r * 0.2}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
  } else if (/sorrow|sad/.test(l)) {
    brows = `<path d="M${cx - ex - r * 0.16} ${eyeY - r * 0.16} l${r * 0.3} ${-r * 0.1} M${cx + ex + r * 0.16} ${eyeY - r * 0.16} l${-r * 0.3} ${-r * 0.1}" stroke="${INK}" stroke-width="${r * 0.05}" stroke-linecap="round"/>`;
    mouth = `<path d="M${cx - r * 0.24} ${cy + r * 0.48} q${r * 0.24} ${-r * 0.22} ${r * 0.48} 0" stroke="${INK}" stroke-width="${r * 0.05}" fill="none"/>`;
  } else if (/surpris/.test(l)) {
    eyes = `<circle cx="${cx - ex}" cy="${eyeY}" r="${r * 0.11}" fill="none" stroke="${INK}" stroke-width="${r * 0.04}"/><circle cx="${cx + ex}" cy="${eyeY}" r="${r * 0.11}" fill="none" stroke="${INK}" stroke-width="${r * 0.04}"/>`;
    mouth = `<ellipse cx="${cx}" cy="${cy + r * 0.42}" rx="${r * 0.1}" ry="${r * 0.14}" fill="${INK}"/>`;
  }
  return `<g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${col.skin}" stroke="${INK}" stroke-width="${r * 0.04}"/><path d="M${cx - r} ${cy - r * 0.1} Q${cx} ${cy - r * 1.7} ${cx + r} ${cy - r * 0.1} Q${cx} ${cy - r * 0.7} ${cx - r} ${cy - r * 0.1} Z" fill="${col.hair}"/>${brows}${eyes}${mouth}<path d="M${cx - r * 1.5} ${cy + r * 2.2} Q${cx} ${cy + r * 1.1} ${cx + r * 1.5} ${cy + r * 2.2} Z" fill="${col.coat}" stroke="${INK}" stroke-width="${r * 0.04}"/></g>`;
}

export function referenceFixtureSVG(c: Character, kind: ReferenceKind, label: string, outfitKey: string | null, seed: number, w: number, h: number): string {
  const col = colors(c, kind === "outfit" ? outfitKey ?? "outfit" : null);
  const rng = mulberry32(seed);
  const human = c.species.toLowerCase() === "human";
  let body = "";
  if (kind === "turnaround") {
    const views: ("front" | "three-quarter" | "back")[] = ["front", "three-quarter", "back"];
    body = views.map((v, i) => (human ? humanFigure((w / 4) * (i + 1), h - 70, h / 620, col, v) : creatureFigure((w / 4) * (i + 1) - 40, h - 70, h / 900, col))).join("");
  } else if (kind === "expression") {
    body = human ? face(w / 2, h / 2 - 40, Math.min(w, h) * 0.22, col, label) : creatureFigure(w / 2 - 60, h - 160, h / 520, col);
  } else {
    body = human ? humanFigure(w / 2, h - 90, h / 560, col, "front", kind === "pose" ? label : "standing") : creatureFigure(w / 2 - 60, h - 120, h / 600, col);
  }
  const jitter = Math.round(rng() * 6);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${BG}"/>${grid(w, h)}<ellipse cx="${w / 2}" cy="${h - 64 + jitter}" rx="${w * 0.42}" ry="14" fill="${INK}" opacity=".08"/>${body}<rect x="6" y="6" width="${w - 12}" height="${h - 12}" fill="none" stroke="${INK}" stroke-opacity=".15" stroke-dasharray="12 10"/></svg>`;
}

export function referenceFixtureAsset(c: Character, kind: ReferenceKind, label: string, outfitKey: string | null, seed: number, w: number, h: number): AssetRef {
  const svg = referenceFixtureSVG(c, kind, label, outfitKey, seed, w, h);
  return {
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    kind: "image",
    width: w,
    height: h,
    provenance: { source: "procedural", provider: "cineink-fixture", model: null, seed, createdAt: new Date().toISOString() },
  };
}
