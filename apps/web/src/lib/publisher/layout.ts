/**
 * Comic Publisher — page formats, panel templates and pagination (Prompt 6).
 *
 * Coordinates are pixels at the format's native resolution (print = 300 dpi), so
 * the same layout drives on-screen SVG, PNG export and the PDF.
 */
import type { Panel, Publication, Scene, Screenplay, Shot } from "../contracts";

export interface PageFormat {
  id: Publication["format"];
  name: string;
  trimMm: [number, number];
  bleedMm: number;
  dpi: number | null;
  /** Pixels per millimetre at native resolution. */
  pxPerMm: number;
  /** Base lettering size as a fraction of the trim width. */
  letterScale: number;
  covers: boolean;
}

const MM_PER_IN = 25.4;
const TRIM: [number, number] = [168.3, 260.4]; // US comic book trim, 6.625 × 10.25 in

export const FORMATS: Record<Publication["format"], PageFormat> = {
  "print-comic": { id: "print-comic", name: "Print comic · 6.625×10.25 in", trimMm: TRIM, bleedMm: 3.2, dpi: 300, pxPerMm: 300 / MM_PER_IN, letterScale: 0.0205, covers: true },
  "web-page": { id: "web-page", name: "Web pages · 1600 px wide", trimMm: TRIM, bleedMm: 0, dpi: null, pxPerMm: 1600 / TRIM[0], letterScale: 0.0215, covers: true },
  webtoon: { id: "webtoon", name: "Vertical webcomic · 800 px column", trimMm: [TRIM[0], TRIM[1]], bleedMm: 0, dpi: null, pxPerMm: 800 / TRIM[0], letterScale: 0.036, covers: true },
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ---------------------------------------------------------------------------
// Templates: rows of relative heights, each row a list of relative column widths.
// Staggered widths (1.25 : 1) keep grids from looking like a spreadsheet.
// ---------------------------------------------------------------------------

export interface Template {
  id: string;
  name: string;
  rows: { h: number; cols: number[] }[];
}

export const TEMPLATES: Template[] = [
  { id: "splash", name: "Full-page splash", rows: [{ h: 1, cols: [1] }] },
  { id: "stack-2", name: "Two tiers", rows: [{ h: 1.15, cols: [1] }, { h: 1, cols: [1] }] },
  { id: "widescreen-3", name: "Cinematic widescreen ×3", rows: [{ h: 1, cols: [1] }, { h: 1, cols: [1] }, { h: 1, cols: [1] }] },
  { id: "mixed-1-2", name: "Wide over two", rows: [{ h: 1.25, cols: [1] }, { h: 1, cols: [1.25, 1] }] },
  { id: "mixed-2-1", name: "Two over wide", rows: [{ h: 1, cols: [1, 1.25] }, { h: 1.25, cols: [1] }] },
  { id: "feature-1-3", name: "Feature + three", rows: [{ h: 1.7, cols: [1] }, { h: 1, cols: [1, 1.15, 1] }] },
  { id: "tiers-2x2", name: "Four-up", rows: [{ h: 1, cols: [1.25, 1] }, { h: 1, cols: [1, 1.25] }] },
  { id: "mixed-1-2-1", name: "Wide · two · wide", rows: [{ h: 0.9, cols: [1] }, { h: 1.2, cols: [1, 1.25] }, { h: 0.9, cols: [1] }] },
  { id: "mixed-1-2-2", name: "Wide over four", rows: [{ h: 1, cols: [1] }, { h: 1, cols: [1.25, 1] }, { h: 1, cols: [1, 1.25] }] },
  { id: "classic-6", name: "Classic six-panel", rows: [{ h: 1, cols: [1.25, 1] }, { h: 1, cols: [1, 1.25] }, { h: 1, cols: [1.25, 1] }] },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
export const slotsOf = (t: Template) => t.rows.reduce((n, r) => n + r.cols.length, 0);

export function templateRects(t: Template, box: Rect, gutter: number): Rect[] {
  const out: Rect[] = [];
  const hTotal = t.rows.reduce((n, r) => n + r.h, 0);
  const usableH = box.h - gutter * (t.rows.length - 1);
  let y = box.y;
  for (const row of t.rows) {
    const rh = (usableH * row.h) / hTotal;
    const wTotal = row.cols.reduce((n, c) => n + c, 0);
    const usableW = box.w - gutter * (row.cols.length - 1);
    let x = box.x;
    for (const c of row.cols) {
      const cw = (usableW * c) / wTotal;
      out.push({ x, y, w: cw, h: rh });
      x += cw + gutter;
    }
    y += rh + gutter;
  }
  return out;
}

const FAR: Shot[] = ["establishing", "wide", "high-angle"];
const isFar = (p: Panel) => FAR.includes(p.shot);

/** Pick a template from panel count and shot types. */
export function chooseTemplate(panels: Panel[]): string {
  const n = panels.length;
  const firstFar = panels[0] ? isFar(panels[0]) : false;
  switch (n) {
    case 1:
      return "splash";
    case 2:
      return "stack-2";
    case 3:
      return panels.every(isFar) ? "widescreen-3" : firstFar ? "mixed-1-2" : "mixed-2-1";
    case 4:
      return firstFar && !isFar(panels[3]) ? "feature-1-3" : firstFar ? "mixed-1-2-1" : "tiers-2x2";
    case 5:
      return "mixed-1-2-2";
    default:
      return "classic-6";
  }
}

/** Split a scene's panels into page-sized chunks (≤6), avoiding a lonely last panel. */
export function chunkPanels(panels: Panel[]): Panel[][] {
  if (panels.length <= 6) return [panels];
  const chunks: Panel[][] = [];
  let rest = [...panels];
  while (rest.length > 6) {
    const take = rest.length - 6 < 2 ? 4 : 6;
    chunks.push(rest.slice(0, take));
    rest = rest.slice(take);
  }
  chunks.push(rest);
  return chunks;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export type PageKind = "cover-front" | "credits" | "story" | "back-cover";

export interface PageSpec {
  key: string;
  kind: PageKind;
  /** Printed folio (story + credits pages); covers are unnumbered. */
  number: number | null;
  templateId: string | null;
  scene: Scene | null;
  chapter: { index: number; title: string } | null;
  panels: Panel[];
  /** Webtoon pages have variable height (px). */
  height?: number;
}

export function pageKeyFor(sceneId: string, chunk: number): string {
  return `${sceneId}#${chunk}`;
}

export function paginate(sp: Screenplay, pub: Publication): { pages: PageSpec[]; notes: string[] } {
  const fmt = FORMATS[pub.format];
  const pages: PageSpec[] = [];
  const notes: string[] = [];
  let folio = 1;
  if (fmt.covers) {
    pages.push({ key: "cover-front", kind: "cover-front", number: null, templateId: null, scene: null, chapter: null, panels: [] });
    if (pub.format !== "webtoon") pages.push({ key: "credits", kind: "credits", number: folio++, templateId: null, scene: null, chapter: null, panels: [] });
  }
  for (const scene of sp.scenes) {
    let panels = scene.panels;
    // Opening splash: the first scene's establishing shot gets a full page (print/web pages).
    if (pub.format !== "webtoon" && scene.index === 0 && panels.length >= 3 && panels[0].shot === "establishing") {
      const key = pageKeyFor(scene.id, -1);
      pages.push({ key, kind: "story", number: folio++, templateId: pub.pageTemplates[key] ?? "splash", scene, chapter: pub.chapterHeadings ? { index: scene.index, title: scene.title } : null, panels: [panels[0]] });
      panels = panels.slice(1);
    }
    const chunks = pub.format === "webtoon" ? [panels] : chunkPanels(panels);
    chunks.forEach((chunk, ci) => {
      const key = pageKeyFor(scene.id, ci);
      const first = !pages.some((p) => p.scene?.id === scene.id);
      const override = pub.pageTemplates[key];
      const tpl = override && templateById(override) && slotsOf(templateById(override)!) === chunk.length ? override : chooseTemplate(chunk);
      if (override && tpl !== override) notes.push(`Page ${folio}: template "${override}" has a different number of panels than this page (${chunk.length}); using "${tpl}".`);
      pages.push({
        key,
        kind: "story",
        number: pub.format === "webtoon" ? null : folio++,
        templateId: pub.format === "webtoon" ? null : tpl,
        scene,
        chapter: first && pub.chapterHeadings ? { index: scene.index, title: scene.title } : null,
        panels: chunk,
      });
    });
  }
  if (fmt.covers) pages.push({ key: "back-cover", kind: "back-cover", number: null, templateId: null, scene: null, chapter: null, panels: [] });
  if (pub.format === "print-comic" && pages.length % 4 !== 0) {
    notes.push(`Print: ${pages.length} pages including covers. Printers bind in multiples of 4, so ${4 - (pages.length % 4)} blank page(s) will be added.`);
  }
  return { pages, notes };
}

/** Page size in native pixels (trim + bleed on both sides). */
export function pageSize(pub: Publication): { w: number; h: number; bleed: number } {
  const f = FORMATS[pub.format];
  const bleed = f.bleedMm * f.pxPerMm;
  return { w: Math.round(f.trimMm[0] * f.pxPerMm + 2 * bleed), h: Math.round(f.trimMm[1] * f.pxPerMm + 2 * bleed), bleed: Math.round(bleed) };
}

/** Webtoon panel heights by shot distance (relative to column width). */
export function webtoonPanelHeight(shot: Shot, width: number): number {
  if (FAR.includes(shot)) return Math.round(width * 0.62);
  if (shot === "close" || shot === "extreme-close") return Math.round(width * 1.12);
  return Math.round(width * 0.95);
}
