"use client";
/**
 * Browser-side comic exports (Prompt 9). Everything here runs locally in the visitor's
 * browser: page layout with real font metrics, PNG pages, the multipage PDF, the vertical
 * webcomic sequence, original illustrations and the asset ZIP. Nothing is uploaded.
 */
import { strToU8, zipSync, type Zippable } from "fflate";
import type { Publication, Screenplay } from "../contracts";
import { canvasMeasurer } from "../publisher/lettering";
import { resolveFamilies, type Families } from "../publisher/backends";
import { buildPDF, pagePNG } from "../publisher/exporters";
import { renderPublication } from "../publisher/render";
import { coverAssetFor } from "../demo/cachedArt";
import type { RenderedPage } from "../publisher/types";

export async function fontsReady(): Promise<Families> {
  const fam = resolveFamilies();
  await Promise.all([`700 40px ${fam.letter}`, `400 40px ${fam.display}`, `400 20px ${fam.body}`, `500 20px ${fam.mono}`].map((f) => document.fonts.load(f).catch(() => [])));
  await document.fonts.ready;
  return fam;
}

/** Lay out the book in a given format with exact canvas metrics. */
export async function layoutBook(sp: Screenplay, format: Publication["format"]): Promise<{ pages: RenderedPage[]; fam: Families; errors: number }> {
  const fam = await fontsReady();
  const out = renderPublication(sp, { ...sp.publication, format }, { measure: canvasMeasurer(fam), coverAsset: coverAssetFor(sp) });
  return { pages: out.pages, fam, errors: out.issues.filter((i) => i.severity === "error").length };
}

const slug = (s: string) => s.replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();

async function blobBytes(b: Blob): Promise<Uint8Array> {
  return new Uint8Array(await b.arrayBuffer());
}

export async function pagesZip(sp: Screenplay, format: Publication["format"], onProgress?: (d: number, t: number) => void): Promise<{ blob: Blob; count: number; size: string }> {
  const { pages, fam } = await layoutBook(sp, format);
  const files: Zippable = {};
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    files[`${String(i + 1).padStart(2, "0")}-${slug(p.number != null ? `page-${p.number}` : p.title || p.kind)}.png`] = [await blobBytes(await pagePNG(p, fam)), { level: 0 }];
    onProgress?.(i + 1, pages.length);
  }
  files["README.txt"] = strToU8(readme(sp, `${pages.length} ${format} pages at ${pages[0]?.width}×${pages[0]?.height} px (native layout resolution; lettering rendered by Cineink).`));
  return { blob: new Blob([zipSync(files) as BlobPart], { type: "application/zip" }), count: pages.length, size: `${pages[0]?.width}×${pages[0]?.height}` };
}

export async function bookPdf(sp: Screenplay, onProgress?: (d: number, t: number) => void): Promise<{ blob: Blob; pages: number }> {
  const { pages, fam } = await layoutBook(sp, "print-comic");
  const bytes = await buildPDF(pages, fam, "print-comic", sp.title, { encoding: "jpeg", quality: 0.92, onProgress });
  return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), pages: pages.length };
}

/** Original illustrations exactly as stored (no re-encoding, original resolution). */
export async function illustrationFiles(sp: Screenplay, extra: { name: string; url: string }[] = []): Promise<{ files: Zippable; count: number; missing: string[] }> {
  const files: Zippable = {};
  const missing: string[] = [];
  const list = [
    ...sp.scenes.flatMap((s) =>
      s.panels
        .filter((p) => p.art && !p.art.url.startsWith("data:"))
        .map((p) => ({ name: `S${s.index + 1}-P${p.index + 1}-${p.id}`, url: p.art!.url })),
    ),
    ...extra,
  ];
  for (const it of list) {
    try {
      const r = await fetch(it.url);
      if (!r.ok) throw new Error(String(r.status));
      const ext = (it.url.split("?")[0].split(".").pop() || "png").toLowerCase();
      files[`${it.name}.${ext}`] = [new Uint8Array(await r.arrayBuffer()), { level: 0 }];
    } catch {
      missing.push(it.url);
    }
  }
  return { files, count: Object.keys(files).length, missing };
}

export async function illustrationsZip(sp: Screenplay, extra: { name: string; url: string }[] = []): Promise<{ blob: Blob; count: number; missing: string[] }> {
  const { files, count, missing } = await illustrationFiles(sp, extra);
  files["README.txt"] = strToU8(readme(sp, `${count} original illustrations, byte-identical to the stored files (no re-encoding).`));
  return { blob: new Blob([zipSync(files) as BlobPart], { type: "application/zip" }), count, missing };
}

/** One ZIP with the project JSON, original art, subtitles and a provenance README. */
export async function assetZip(sp: Screenplay, projectJson: string, extras: { name: string; url: string }[], texts: Record<string, string>): Promise<{ blob: Blob; count: number; missing: string[] }> {
  const { files: art, missing } = await illustrationFiles(sp);
  const files: Zippable = { illustrations: art, "project.cineink.json": strToU8(projectJson) };
  for (const e of extras) {
    try {
      const r = await fetch(e.url);
      if (!r.ok) throw new Error(String(r.status));
      files[e.name] = [new Uint8Array(await r.arrayBuffer()), { level: 0 }];
    } catch {
      missing.push(e.url);
    }
  }
  for (const [n, t] of Object.entries(texts)) files[n] = strToU8(t);
  files["README.txt"] = strToU8(readme(sp, "Project JSON, original illustrations, subtitles and audio where available."));
  const count = Object.keys(art).length + extras.length + Object.keys(texts).length + 2;
  return { blob: new Blob([zipSync(files) as BlobPart], { type: "application/zip" }), count, missing };
}

function readme(sp: Screenplay, what: string): string {
  const sources = sp.scenes
    .flatMap((s) => s.panels)
    .reduce<Record<string, number>>((m, p) => {
      const k = p.art?.provenance.source ?? "procedural";
      m[k] = (m[k] ?? 0) + 1;
      return m;
    }, {});
  return [
    `${sp.title} — exported from Cineink on ${new Date().toISOString()}`,
    "",
    what,
    "",
    `Panel art provenance: ${Object.entries(sources).map(([k, n]) => `${n} ${k}`).join(", ")}.`,
    "gpu-cached = SDXL + IP-Adapter rendered on a rented Vast.ai RTX 3090, human-reviewed, cached.",
    "procedural = code-drawn draft frame (not AI).",
    "Original fictional story and characters.",
  ].join("\n");
}
