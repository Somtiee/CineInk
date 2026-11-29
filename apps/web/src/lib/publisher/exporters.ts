"use client";
/**
 * Exports (Prompt 6):
 * - SVG page: vector shapes and live text; images referenced as in the app.
 * - PNG page: canvas render at native resolution (print = 300 dpi incl. bleed).
 * - PDF: every page rendered at native resolution and placed at true trim+bleed
 *   size with pdf-lib. Lettering is rasterised at 300 dpi in v1 (documented).
 */
import { PDFDocument } from "pdf-lib";
import type { Publication } from "../contracts";
import { pageToCanvas, pageToSVG, type Families } from "./backends";
import { FORMATS } from "./layout";
import type { RenderedPage } from "./types";

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportSVG(page: RenderedPage, fam: Families, base: string) {
  download(new Blob([pageToSVG(page, fam, { standalone: true })], { type: "image/svg+xml" }), `${base}-${page.key.replace(/[^a-z0-9-]/gi, "_")}.svg`);
}

export async function exportPNG(page: RenderedPage, fam: Families, base: string) {
  const canvas = await pageToCanvas(page, fam, 1);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (blob) download(blob, `${base}-${page.key.replace(/[^a-z0-9-]/gi, "_")}.png`);
}

/** Points per pixel so the PDF page has the true physical size. */
export function pointsPerPixel(format: Publication["format"]): number {
  const f = FORMATS[format];
  return 72 / 25.4 / f.pxPerMm;
}

/**
 * Builds the PDF bytes. "lossless" embeds PNG pages (largest, archival); "jpeg" embeds
 * JPEG at the given quality (Prompt 9: the downloadable flagship book uses JPEG 92 % at
 * 300 dpi so it stays a practical web download). Pages keep true trim + bleed size.
 */
export async function buildPDF(
  pages: RenderedPage[],
  fam: Families,
  format: Publication["format"],
  title: string,
  opts: { encoding?: "lossless" | "jpeg"; quality?: number; onProgress?: (done: number, total: number) => void; subject?: string } = {},
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor("Cineink");
  pdf.setSubject(opts.subject ?? `${title} — comic book`);
  pdf.setCreator("Cineink publishing engine");
  pdf.setProducer("Cineink + pdf-lib");
  pdf.setCreationDate(new Date());
  const k = pointsPerPixel(format);
  const jpeg = opts.encoding === "jpeg";
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const canvas = await pageToCanvas(p, fam, 1);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, jpeg ? "image/jpeg" : "image/png", jpeg ? (opts.quality ?? 0.92) : undefined));
    if (!blob) throw new Error(`Page ${p.key} could not be rasterised.`);
    const bytes = await blob.arrayBuffer();
    const img = jpeg ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
    const page = pdf.addPage([p.width * k, p.height * k]);
    page.drawImage(img, { x: 0, y: 0, width: p.width * k, height: p.height * k });
    opts.onProgress?.(i + 1, pages.length);
  }
  return pdf.save();
}

export async function exportPDF(pages: RenderedPage[], fam: Families, format: Publication["format"], title: string, base: string, onProgress?: (done: number, total: number) => void) {
  const bytes = await buildPDF(pages, fam, format, title, { onProgress });
  download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${base}.pdf`);
}

/** PNG blob of one page at native resolution (print = 300 dpi incl. bleed; web = 1600 px wide). */
export async function pagePNG(page: RenderedPage, fam: Families): Promise<Blob> {
  const canvas = await pageToCanvas(page, fam, 1);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error(`Page ${page.key} could not be rasterised.`);
  return blob;
}

export { download as downloadBlob };
