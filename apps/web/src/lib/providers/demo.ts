/**
 * DEMO provider — no GPU. Story/storyboard/prompt engines run in the browser.
 * Art: cached GPU renders from /demo/manifest.json when they exist for a panel
 * (labelled gpu-cached with their original provenance), otherwise a procedural
 * draft frame (labelled procedural). Never claims live inference.
 */
import { AssetRefSchema, EvidenceEntrySchema, type AssetRef, type EvidenceEntry, type Screenplay, type StoryInput } from "../contracts";
import { draftFrameAsset } from "../engines/draftFrame";
import { referenceFixtureAsset } from "../engines/referenceFixture";
import { histogramIntersection, hexPaletteHistogram, imageHistogram } from "../engines/consistency";
import { directStory } from "../engines/storyDirector";
import { checkContent } from "../safety";
import { z } from "zod";
import { SafetyError, UnavailableError, type StudioProvider } from "./types";
import { nowIso } from "../engines/util";

const ManifestSchema = z.object({
  assets: z.record(z.string(), AssetRefSchema), // key: panel id or character id
});

let manifestCache: Promise<Record<string, AssetRef>> | null = null;
export function loadDemoManifest(fetchImpl: typeof fetch = fetch): Promise<Record<string, AssetRef>> {
  manifestCache ??= fetchImpl("/demo/manifest.json")
    .then((r) => (r.ok ? r.json() : { assets: {} }))
    .then((j) => ManifestSchema.parse(j).assets)
    .catch(() => ({}));
  return manifestCache;
}


export function createDemoProvider(): StudioProvider {
  return {
    mode: "demo",
    label: "Demo · in-browser engines",
    availability: {
      story: { available: true },
      image: { available: true, reason: "Demo: renders are labelled procedural fixtures (no AI) unless a cached Vast.ai render exists." },
      consistency: { available: true, reason: "Palette heuristic (not CLIP) in demo mode." },
      voice: { available: false, reason: "Kokoro TTS runs on the GPU worker. Demo narration uses your browser's built-in voice." },
      motionExport: { available: false, reason: "MP4 export uses FFmpeg on the worker. Demo can record WebM in your browser." },
      evidence: { available: true },
    },
    async directStory(input: StoryInput): Promise<Screenplay> {
      const s = checkContent(`${input.title}\n${input.text}`);
      if (!s.ok) throw new SafetyError(s.reasons);
      return directStory(input);
    },
    async renderImage(req, ctx) {
      const s = checkContent(req.prompt);
      if (!s.ok) throw new SafetyError(s.reasons);
      const m = await loadDemoManifest();
      const f = ctx.fixture;
      if (f.kind === "panel") {
        // Real GPU output cached from a Vast session wins (labelled gpu-cached); take 1 only.
        if (f.take === 1 && m[f.panel.id]) return m[f.panel.id];
        const a = draftFrameAsset(f.scene, f.panel, f.cast);
        return { ...a, provenance: { ...a.provenance, seed: req.seed, createdAt: nowIso() } };
      }
      const key = `ref:${f.character.id}:${f.refKind}:${f.label}`;
      if (m[key]) return m[key];
      return referenceFixtureAsset(f.character, f.refKind, f.label, f.outfitKey, req.seed, req.width, req.height);
    },
    async scoreConsistency(anchorUrl, candidateUrls, palette, boxes) {
      if (!palette?.length && !anchorUrl) throw new UnavailableError("The palette heuristic needs an anchor image or the character's DNA palette.");
      // Compare against the anchor image when there is one, else the DNA palette.
      let ref = palette?.length ? hexPaletteHistogram(palette, 4) : new Float32Array(64);
      if (anchorUrl) {
        const a = await imageHistogram(anchorUrl, 64, boxes?.anchorBox ?? null).catch(() => null);
        if (a) {
          const coarseA = new Float32Array(64);
          for (let r = 0; r < 8; r++) for (let g = 0; g < 8; g++) for (let b = 0; b < 8; b++) coarseA[(r >> 1) * 16 + (g >> 1) * 4 + (b >> 1)] += a[r * 64 + g * 8 + b];
          ref = coarseA;
        }
      }
      const scores: number[] = [];
      for (const [i, url] of candidateUrls.entries()) {
        const h = await imageHistogram(url, 64, boxes?.candidateBoxes?.[i] ?? null).catch(() => null);
        if (!h) {
          scores.push(0);
          continue;
        }
        // Re-bin 8³ → 4³ for a coarser, palette-friendly comparison.
        const coarse = new Float32Array(64);
        for (let r = 0; r < 8; r++) for (let g = 0; g < 8; g++) for (let b = 0; b < 8; b++) coarse[(r >> 1) * 16 + (g >> 1) * 4 + (b >> 1)] += h[r * 64 + g * 8 + b];
        scores.push(Math.round(histogramIntersection(ref, coarse) * 1000) / 1000);
      }
      return { method: "palette-heuristic", scores, provenance: { source: "procedural", provider: "palette-heuristic", createdAt: nowIso() } };
    },
    async synthesizeVoice() {
      throw new UnavailableError("Kokoro TTS runs on the GPU worker.");
    },
    async renderMotion() {
      throw new UnavailableError("MP4 export runs FFmpeg on the GPU worker.");
    },
    async evidence(): Promise<EvidenceEntry[]> {
      const r = await fetch("/demo/evidence.json").catch(() => null);
      if (!r?.ok) return [];
      return z.array(EvidenceEntrySchema).parse(await r.json());
    },
  };
}
