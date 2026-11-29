/**
 * Page renderer (Prompt 6): turns paginated specs into display lists.
 * Covers, credits/contents, chapter headings, story pages, webtoon strips and
 * folios are designed as one system with the brand typography — not images in boxes.
 */
import type { AssetRef, Panel, Publication, Scene, Screenplay } from "../contracts";
import { draftFrameAsset } from "../engines/draftFrame";
import { FORMATS, pageSize, paginate, templateById, templateRects, webtoonPanelHeight, type PageSpec, type Rect } from "./layout";
import { fitText, letterPanel, wrapText, type LetterStyle } from "./lettering";
import type { FontSpec, Issue, Item, Measurer, RenderedPage } from "./types";

const INK = "#131311";
const IVORY = "#F4EFE6";
const GOLD = "#E9B86E";
const MUTED = "#6B665C";

export interface RenderOptions {
  measure: Measurer;
  /** Override art lookup (tests); defaults to panel.art or a procedural draft frame. */
  assetFor?: (scene: Scene, panel: Panel) => AssetRef;
  /** A dedicated front-cover render (e.g. the approved flagship cover); else a wide panel is used. */
  coverAsset?: AssetRef | null;
}

export interface Publication$ {
  pages: RenderedPage[];
  issues: Issue[];
  notes: string[];
  format: Publication["format"];
}

function defaultAsset(sp: Screenplay) {
  return (scene: Scene, panel: Panel) => panel.art ?? draftFrameAsset(scene, panel, sp.characters);
}

/** Cover-fit an image into a frame with a focal point and zoom. */
export function coverDest(frame: Rect, natW: number, natH: number, framing: { x: number; y: number; zoom: number }): Rect {
  const scale = Math.max(frame.w / natW, frame.h / natH) * framing.zoom;
  const w = natW * scale;
  const h = natH * scale;
  return { x: frame.x - (w - frame.w) * framing.x, y: frame.y - (h - frame.h) * framing.y, w, h };
}

function imageItem(asset: AssetRef, frame: Rect, framing: { x: number; y: number; zoom: number }, alt: string): Item {
  const natW = asset.width ?? 1600;
  const natH = asset.height ?? 1000;
  return { t: "image", href: asset.url, alt, frame, dest: coverDest(frame, natW, natH, framing) };
}

function textBlock(items: Item[], text: string, x: number, y: number, maxW: number, font: FontSpec, fill: string, measure: Measurer, opts: { anchor?: "start" | "middle" | "end"; lineHeight?: number; maxLines?: number } = {}): number {
  let lines = wrapText(text, maxW, font, measure);
  if (opts.maxLines && lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:]?$/, "")}…`;
  }
  const lh = font.size * (opts.lineHeight ?? 1.35);
  lines.forEach((l, i) => items.push({ t: "text", x, y: y + i * lh, text: l, font, fill, anchor: opts.anchor ?? "start" }));
  return y + lines.length * lh;
}

function folio(items: Item[], page: PageSpec, W: number, H: number, bleed: number, pub: Publication) {
  if (!pub.pageNumbers || page.number == null) return;
  const size = W * 0.016;
  const y = H - bleed - (pub.marginMm * FORMATS[pub.format].pxPerMm) / 2 + size / 3;
  const even = page.number % 2 === 0;
  // Outer-corner folios: left on even (verso), right on odd (recto) pages.
  items.push({ t: "text", x: even ? bleed + W * 0.06 : W - bleed - W * 0.06, y, text: String(page.number).padStart(2, "0"), font: { role: "mono", size, weight: 500, tracking: size * 0.1 }, fill: MUTED, anchor: even ? "start" : "end" });
}

function chapterBand(items: Item[], chapter: { index: number; title: string }, box: Rect, W: number, measure: Measurer): number {
  const small = W * 0.0135;
  items.push({ t: "text", x: box.x, y: box.y + small, text: `CHAPTER ${String(chapter.index + 1).padStart(2, "0")}`, font: { role: "mono", size: small, weight: 500, tracking: small * 0.35 }, fill: "#8A6424" });
  const titleFont: FontSpec = { role: "display", size: W * 0.052, weight: 400 };
  const fit = fitText(chapter.title, box.w, titleFont.size * 1.3, titleFont, W * 0.032, measure, 1.05);
  const ty = box.y + small * 1.8 + fit.font.size;
  items.push({ t: "text", x: box.x, y: ty, text: fit.lines[0] ?? chapter.title, font: fit.font, fill: INK });
  const ruleY = ty + fit.font.size * 0.42;
  items.push({ t: "rect", x: box.x, y: ruleY, w: box.w, h: Math.max(2, W * 0.0012), fill: INK });
  return ruleY + W * 0.022 - box.y;
}

function letterStyle(pub: Publication, W: number): LetterStyle {
  const f = FORMATS[pub.format];
  return { base: W * f.letterScale, caps: pub.allCaps, ink: INK, balloon: "#FFFFFF", caption: "#F2DDB0", stroke: Math.max(2, W * 0.0017) };
}

function storyPage(sp: Screenplay, pub: Publication, page: PageSpec, o: Required<RenderOptions>): RenderedPage {
  const { w: W, h: H, bleed } = pageSize(pub);
  const fmt = FORMATS[pub.format];
  const items: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: pub.paper }];
  const issues: Issue[] = [];
  const margin = pub.marginMm * fmt.pxPerMm;
  const gutter = pub.gutterMm * fmt.pxPerMm;
  const border = pub.borderMm * fmt.pxPerMm;
  const box: Rect = { x: bleed + margin, y: bleed + margin, w: W - 2 * (bleed + margin), h: H - 2 * (bleed + margin) };
  if (page.chapter) {
    const used = chapterBand(items, page.chapter, box, W, o.measure);
    box.y += used;
    box.h -= used;
  }
  const tpl = templateById(page.templateId ?? "classic-6")!;
  const rects = templateRects(tpl, box, gutter);
  const st = letterStyle(pub, W);
  const panels: RenderedPage["panels"] = [];
  const balloons: RenderedPage["balloons"] = [];
  const letters: Item[] = [];
  page.panels.forEach((panel, i) => {
    const r = rects[i];
    if (!r) return;
    const asset = o.assetFor(page.scene!, panel);
    items.push({ t: "rect", x: r.x, y: r.y, w: r.w, h: r.h, fill: "#DCD3C2" });
    items.push(imageItem(asset, r, panel.framing ?? { x: 0.5, y: 0.5, zoom: 1 }, `${panel.shot} shot: ${panel.action}`));
    if (border > 0) items.push({ t: "rect", x: r.x, y: r.y, w: r.w, h: r.h, stroke: pub.borderColor, sw: border });
    panels.push({ panelId: panel.id, sceneId: page.scene!.id, order: i + 1, rect: r });
    const L = letterPanel(panel, r, sp.characters, st, o.measure, page.key);
    letters.push(...L.items);
    balloons.push(...L.balloons.map((b) => ({ panelId: panel.id, ...b })));
    issues.push(...L.issues);
    const ratio = (asset.width ?? 16) / (asset.height ?? 10) / (r.w / r.h);
    // Draft frames are fixed 16:10 placeholders; real renders are compiled at the slot's aspect.
    if (asset.provenance.source !== "procedural" && (ratio > 2.2 || ratio < 0.45)) issues.push({ severity: "warn", pageKey: page.key, panelId: panel.id, message: `Art aspect differs a lot from the frame (crop ≈ ${Math.round((1 - Math.min(ratio, 1 / ratio)) * 100)}%). Adjust framing in the Storyboard or render at a closer aspect.` });
  });
  if (page.panels.length > rects.length) issues.push({ severity: "error", pageKey: page.key, message: `${page.panels.length - rects.length} panel(s) don't fit this template.` });
  items.push(...letters);
  folio(items, page, W, H, bleed, pub);
  return { key: page.key, kind: "story", number: page.number, title: page.chapter?.title ?? page.scene?.title ?? "", templateId: page.templateId, width: W, height: H, items, panels, balloons, issues };
}

function webtoonStrip(sp: Screenplay, pub: Publication, page: PageSpec, o: Required<RenderOptions>): RenderedPage {
  const W = Math.round(FORMATS.webtoon.trimMm[0] * FORMATS.webtoon.pxPerMm);
  const gutter = W * 0.06;
  const items: Item[] = [];
  const issues: Issue[] = [];
  const panels: RenderedPage["panels"] = [];
  const balloons: RenderedPage["balloons"] = [];
  const letters: Item[] = [];
  let y = 0;
  const head = W * 0.36;
  if (page.chapter) {
    y = head;
  }
  const st = letterStyle(pub, W);
  page.panels.forEach((panel, i) => {
    const h = webtoonPanelHeight(panel.shot, W);
    const r = { x: 0, y, w: W, h };
    const asset = o.assetFor(page.scene!, panel);
    items.push(imageItem(asset, r, panel.framing ?? { x: 0.5, y: 0.5, zoom: 1 }, `${panel.shot} shot: ${panel.action}`));
    panels.push({ panelId: panel.id, sceneId: page.scene!.id, order: i + 1, rect: r });
    const L = letterPanel(panel, r, sp.characters, st, o.measure, page.key);
    letters.push(...L.items);
    balloons.push(...L.balloons.map((b) => ({ panelId: panel.id, ...b })));
    issues.push(...L.issues);
    // Longer pauses after far shots, tighter between dialogue beats.
    y += h + (["establishing", "wide"].includes(panel.shot) ? gutter * 1.6 : gutter);
  });
  const H = Math.round(y + W * 0.1);
  const bg: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: pub.paper }];
  if (page.chapter) {
    const small = W * 0.022;
    bg.push({ t: "text", x: W / 2, y: head * 0.42, text: `CHAPTER ${String(page.chapter.index + 1).padStart(2, "0")}`, font: { role: "mono", size: small, weight: 500, tracking: small * 0.35 }, fill: "#8A6424", anchor: "middle" });
    const fit = fitText(page.chapter.title, W * 0.86, W * 0.16, { role: "display", size: W * 0.085, weight: 400 }, W * 0.05, o.measure, 1.05);
    fit.lines.forEach((l, k) => bg.push({ t: "text", x: W / 2, y: head * 0.42 + small * 1.6 + fit.font.size * (k + 1) * 1.02, text: l, font: fit.font, fill: INK, anchor: "middle" }));
  }
  return { key: page.key, kind: "story", number: null, title: page.chapter?.title ?? page.scene?.title ?? "", templateId: null, width: W, height: H, items: [...bg, ...items, ...letters], panels, balloons, issues };
}

function provenanceSummary(sp: Screenplay, o: Required<RenderOptions>): string {
  const counts = new Map<string, number>();
  for (const s of sp.scenes) for (const p of s.panels) {
    const src = o.assetFor(s, p).provenance.source;
    counts.set(src, (counts.get(src) ?? 0) + 1);
  }
  const label: Record<string, string> = { procedural: "procedural draft frames (not AI)", "gpu-cached": "SDXL renders (GPU, cached)", "gpu-live": "SDXL renders (GPU)", mock: "mock renders", browser: "browser renders", server: "server renders" };
  return [...counts.entries()].map(([k, n]) => `${n} ${label[k] ?? k}`).join(" · ");
}

function coverArt(sp: Screenplay, pub: Publication, o: Required<RenderOptions>): { scene: Scene; panel: Panel } | null {
  for (const s of sp.scenes) for (const p of s.panels) if (p.id === pub.coverPanelId) return { scene: s, panel: p };
  for (const s of sp.scenes) for (const p of s.panels) if (["establishing", "wide"].includes(p.shot)) return { scene: s, panel: p };
  void o;
  return sp.scenes[0]?.panels[0] ? { scene: sp.scenes[0], panel: sp.scenes[0].panels[0] } : null;
}

function frontCover(sp: Screenplay, pub: Publication, o: Required<RenderOptions>, webtoon: boolean): RenderedPage {
  const { w: pw, h: ph, bleed } = pageSize(pub);
  const W = webtoon ? Math.round(FORMATS.webtoon.trimMm[0] * FORMATS.webtoon.pxPerMm) : pw;
  const H = webtoon ? Math.round(W * 1.45) : ph;
  const b = webtoon ? 0 : bleed;
  const items: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: INK }];
  // Layout: a solid ink masthead, the art in a full-width window, a solid footer.
  // Solid bands (not translucent overlays) keep type legible without hard seams.
  const cover = o.coverAsset;
  if (cover && (cover.height ?? 0) > (cover.width ?? 0)) return portraitCover(sp, pub, o, cover, W, H, b);
  const mastH = H * 0.3;
  const footY = H * 0.78;
  const art = cover ? null : coverArt(sp, pub, o);
  if (cover) items.push(imageItem(cover, { x: 0, y: mastH, w: W, h: footY - mastH }, { x: 0.5, y: 0.45, zoom: 1 }, `Cover: ${sp.title}`));
  if (art) {
    const a = o.assetFor(art.scene, art.panel);
    items.push(imageItem(a, { x: 0, y: mastH, w: W, h: footY - mastH }, art.panel.framing ?? { x: 0.5, y: 0.5, zoom: 1 }, `Cover: ${art.panel.action}`));
  }
  items.push({ t: "rect", x: 0, y: mastH - Math.max(3, W * 0.003), w: W, h: Math.max(3, W * 0.003), fill: GOLD });
  items.push({ t: "rect", x: 0, y: footY, w: W, h: Math.max(3, W * 0.003), fill: GOLD });
  const safe = b + W * 0.07;
  const small = W * 0.017;
  items.push({ t: "text", x: safe, y: b + W * 0.085, text: "A CINEINK PRODUCTION", font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: GOLD });
  items.push({ t: "text", x: W - safe, y: b + W * 0.085, text: pub.issueLabel.toUpperCase(), font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: IVORY, anchor: "end" });
  const titleFont: FontSpec = { role: "display", size: W * 0.15, weight: 400 };
  const fit = fitText(sp.title, W - 2 * safe, H * 0.2, titleFont, W * 0.07, o.measure, 0.98);
  fit.lines.forEach((l, k) => items.push({ t: "text", x: safe, y: b + W * 0.12 + fit.font.size * (k + 0.85), text: l, font: fit.font, fill: IVORY }));
  textBlock(items, sp.logline, safe, footY + W * 0.075, W - 2 * safe, { role: "body", size: W * 0.026, weight: 400 }, IVORY, o.measure, { maxLines: 3 });
  items.push({ t: "rect", x: safe, y: H - b - H * 0.055, w: W * 0.12, h: Math.max(2, W * 0.002), fill: GOLD });
  items.push({ t: "text", x: safe, y: H - b - H * 0.03, text: "ORIGINAL STORY · ORIGINAL CHARACTERS", font: { role: "mono", size: small * 0.85, weight: 500, tracking: small * 0.3 }, fill: IVORY, opacity: 0.75 });
  return { key: "cover-front", kind: "cover-front", templateId: null, number: null, title: "Front cover", width: W, height: H, items, panels: [], balloons: [], issues: [] };
}

/**
 * Portrait cover art (Prompt 9): a solid ink masthead, then the art full-bleed to the bottom
 * edge so a tall image (lighthouse lamp to the rocks) is not cropped to a letterbox. The
 * logline sits on a deliberate ink plate over the darkest part of the art.
 */
function portraitCover(sp: Screenplay, pub: Publication, o: Required<RenderOptions>, cover: AssetRef, W: number, H: number, b: number): RenderedPage {
  const items: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: INK }];
  const mastH = H * 0.255;
  items.push(imageItem(cover, { x: 0, y: mastH, w: W, h: H - mastH }, { x: 0.5, y: 0.47, zoom: 1 }, `Cover: ${sp.title}`));
  const rule = Math.max(3, W * 0.003);
  items.push({ t: "rect", x: 0, y: mastH - rule, w: W, h: rule, fill: GOLD });
  const safe = b + W * 0.07;
  const small = W * 0.017;
  items.push({ t: "text", x: safe, y: b + W * 0.075, text: "A CINEINK PRODUCTION", font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: GOLD });
  items.push({ t: "text", x: W - safe, y: b + W * 0.075, text: pub.issueLabel.toUpperCase(), font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: IVORY, anchor: "end" });
  const fit = fitText(sp.title, W - 2 * safe, mastH - b - W * 0.13, { role: "display", size: W * 0.14, weight: 400 }, W * 0.06, o.measure, 0.98);
  fit.lines.forEach((l, k) => items.push({ t: "text", x: safe, y: b + W * 0.1 + fit.font.size * (k + 0.85), text: l, font: fit.font, fill: IVORY }));
  // Logline plate over the dark water at the bottom of the art.
  const plateW = W * 0.62;
  const plateH = H * 0.115;
  const plateY = H - b - plateH - H * 0.035;
  items.push({ t: "rect", x: safe - W * 0.025, y: plateY, w: plateW, h: plateH, fill: INK, opacity: 0.82 });
  const y2 = textBlock(items, sp.logline, safe, plateY + W * 0.045, plateW - W * 0.05, { role: "body", size: W * 0.024, weight: 400 }, IVORY, o.measure, { maxLines: 3 });
  items.push({ t: "text", x: safe, y: Math.min(plateY + plateH - W * 0.022, y2 + W * 0.03), text: "ORIGINAL STORY · ORIGINAL CHARACTERS", font: { role: "mono", size: small * 0.8, weight: 500, tracking: small * 0.3 }, fill: GOLD });
  return { key: "cover-front", kind: "cover-front", templateId: null, number: null, title: "Front cover", width: W, height: H, items, panels: [], balloons: [], issues: [] };
}

function creditsPage(sp: Screenplay, pub: Publication, pages: PageSpec[], o: Required<RenderOptions>): RenderedPage {
  const { w: W, h: H, bleed } = pageSize(pub);
  const fmt = FORMATS[pub.format];
  const m = bleed + pub.marginMm * fmt.pxPerMm;
  const items: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: pub.paper }];
  const small = W * 0.015;
  let y = m + W * 0.06;
  items.push({ t: "text", x: m, y, text: pub.issueLabel.toUpperCase(), font: { role: "mono", size: small, weight: 500, tracking: small * 0.35 }, fill: "#8A6424" });
  const tf = fitText(sp.title, W - 2 * m, W * 0.2, { role: "display", size: W * 0.09, weight: 400 }, W * 0.05, o.measure, 1);
  tf.lines.forEach((l, k) => items.push({ t: "text", x: m, y: y + tf.font.size * (k + 1.05), text: l, font: tf.font, fill: INK }));
  y += tf.font.size * (tf.lines.length + 0.6);
  y = textBlock(items, sp.synopsis || sp.logline, m, y + W * 0.03, (W - 2 * m) * 0.78, { role: "body", size: W * 0.021, weight: 400 }, "#3A3730", o.measure, { maxLines: 7 });

  // Contents with page numbers.
  y += W * 0.05;
  items.push({ t: "text", x: m, y, text: "CONTENTS", font: { role: "mono", size: small, weight: 500, tracking: small * 0.35 }, fill: "#8A6424" });
  y += W * 0.012;
  for (const p of pages.filter((pp) => pp.chapter)) {
    y += W * 0.042;
    items.push({ t: "rect", x: m, y: y + W * 0.012, w: W - 2 * m, h: 1.5, fill: "#CFC4B0" });
    items.push({ t: "text", x: m, y, text: `${String(p.chapter!.index + 1).padStart(2, "0")}  ${p.chapter!.title}`, font: { role: "display", size: W * 0.03, weight: 400 }, fill: INK });
    items.push({ t: "text", x: W - m, y, text: String(p.number ?? ""), font: { role: "mono", size: W * 0.018, weight: 500 }, fill: MUTED, anchor: "end" });
  }

  // Credits + honest provenance.
  y = H - m - W * 0.2;
  items.push({ t: "text", x: m, y, text: "CREDITS", font: { role: "mono", size: small, weight: 500, tracking: small * 0.35 }, fill: "#8A6424" });
  const credits = [...(pub.credits.length ? pub.credits : ["Written and directed with Cineink"]), `Cast: ${sp.characters.map((c) => c.name).join(", ")}`, `Art: ${provenanceSummary(sp, o)}`, "Lettering set by the Cineink publishing engine (Comic Neue, OFL)"];
  let cy = y + W * 0.035;
  for (const c of credits) cy = textBlock(items, c, m, cy, W - 2 * m, { role: "body", size: W * 0.017, weight: 400 }, "#3A3730", o.measure, { lineHeight: 1.4, maxLines: 2 });
  folio(items, pages.find((p) => p.key === "credits")!, W, H, bleed, pub);
  return { key: "credits", kind: "credits", templateId: null, number: 1, title: "Title & contents", width: W, height: H, items, panels: [], balloons: [], issues: [] };
}

function backCover(sp: Screenplay, pub: Publication, o: Required<RenderOptions>, webtoon: boolean): RenderedPage {
  const { w: pw, h: ph, bleed } = pageSize(pub);
  const W = webtoon ? Math.round(FORMATS.webtoon.trimMm[0] * FORMATS.webtoon.pxPerMm) : pw;
  const H = webtoon ? Math.round(W * 1.1) : ph;
  const b = webtoon ? 0 : bleed;
  const m = b + W * 0.08;
  const items: Item[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: INK }];
  const small = W * 0.016;
  let y = m + W * 0.05;
  items.push({ t: "text", x: m, y, text: webtoon ? "END OF EPISODE" : "THE STORY", font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: GOLD });
  const tf = fitText(sp.title, W - 2 * m, W * 0.16, { role: "display", size: W * 0.075, weight: 400 }, W * 0.045, o.measure, 1);
  tf.lines.forEach((l, k) => items.push({ t: "text", x: m, y: y + tf.font.size * (k + 1.1), text: l, font: tf.font, fill: IVORY }));
  y += tf.font.size * (tf.lines.length + 0.9);
  y = textBlock(items, sp.synopsis || sp.logline, m, y + W * 0.02, W - 2 * m, { role: "body", size: W * 0.024, weight: 400 }, IVORY, o.measure, { maxLines: 8, lineHeight: 1.45 });

  // Cast line-up: anchor art when approved, palette chips otherwise.
  y += W * 0.06;
  items.push({ t: "text", x: m, y, text: "CAST", font: { role: "mono", size: small, weight: 500, tracking: small * 0.4 }, fill: GOLD });
  const cast = sp.bible?.characters ?? sp.characters;
  const cell = Math.min((W - 2 * m) / Math.max(cast.length, 1) - W * 0.03, W * 0.2);
  cast.forEach((c, i) => {
    const x = m + i * (cell + W * 0.03);
    const top = y + W * 0.025;
    const approved = (c.references ?? []).find((r) => r.id === c.anchorReferenceId && r.status === "approved");
    // Approved reference, else the legacy/cached anchor asset (the flagship's approved GPU anchors).
    const anchor = approved?.asset ?? c.anchor ?? null;
    if (anchor) items.push(imageItem(anchor, { x, y: top, w: cell, h: cell }, { x: 0.5, y: 0.22, zoom: 1 }, `${c.name} reference`));
    else c.dna.palette.slice(0, 4).forEach((h, k) => items.push({ t: "rect", x: x + (k * cell) / 4, y: top, w: cell / 4, h: cell, fill: h }));
    items.push({ t: "rect", x, y: top, w: cell, h: cell, stroke: IVORY, sw: 2, opacity: 0.6 });
    items.push({ t: "text", x, y: top + cell + W * 0.035, text: c.name, font: { role: "display", size: W * 0.03, weight: 400 }, fill: IVORY });
  });
  items.push({ t: "text", x: m, y: H - b - W * 0.07, text: "ORIGINAL STORY AND CHARACTERS · MADE WITH CINEINK", font: { role: "mono", size: small * 0.9, weight: 500, tracking: small * 0.3 }, fill: IVORY, opacity: 0.7 });
  items.push({ t: "text", x: m, y: H - b - W * 0.045, text: `Art: ${provenanceSummary(sp, o)}`, font: { role: "body", size: small, weight: 400 }, fill: IVORY, opacity: 0.6 });
  void pub;
  return { key: "back-cover", kind: "back-cover", templateId: null, number: null, title: "Back cover", width: W, height: H, items, panels: [], balloons: [], issues: [] };
}

export function renderPublication(sp: Screenplay, pub: Publication, opts: RenderOptions): Publication$ {
  const o: Required<RenderOptions> = { measure: opts.measure, assetFor: opts.assetFor ?? defaultAsset(sp), coverAsset: opts.coverAsset ?? null };
  const { pages, notes } = paginate(sp, pub);
  const webtoon = pub.format === "webtoon";
  const rendered = pages.map((p) => {
    switch (p.kind) {
      case "cover-front":
        return frontCover(sp, pub, o, webtoon);
      case "credits":
        return creditsPage(sp, pub, pages, o);
      case "back-cover":
        return backCover(sp, pub, o, webtoon);
      default:
        return webtoon ? webtoonStrip(sp, pub, p, o) : storyPage(sp, pub, p, o);
    }
  });
  return { pages: rendered, issues: rendered.flatMap((r) => r.issues), notes, format: pub.format };
}
