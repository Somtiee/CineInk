/**
 * Attach ACCEPTED Vast.ai renders (public/demo/manifest.json, written by
 * services/gpu/scripts/ingest.py) to the flagship screenplay. Each asset keeps
 * its real provenance (source "gpu-cached", GPU, seconds, seed, job id), so the
 * UI labels it "Pre-rendered on Vast.ai — cached". Never claims live inference.
 */
import manifest from "../../../public/demo/manifest.json";
import { AssetRefSchema, type AssetRef, type Screenplay } from "../contracts";

const assets: Record<string, AssetRef> = Object.fromEntries(
  Object.entries((manifest as { assets: Record<string, unknown> }).assets).flatMap(([k, v]) => {
    const r = AssetRefSchema.safeParse(v);
    return r.success ? [[k, r.data]] : [];
  }),
);

export function cachedAsset(key: string): AssetRef | null {
  return assets[key] ?? null;
}

/**
 * Art direction for the ACCEPTED flagship renders (Prompt 9 page review): where balloons sit
 * so they never cover a speaker's face, and focal points so a portrait render placed in a
 * wide slot keeps the head in frame. Values are fractions of the panel frame. Only fills
 * lines/framing the user has not set themselves.
 */
const FLAGSHIP_DIRECTION: Record<string, { framing?: { x: number; y: number; zoom: number }; placements?: Record<number, { x: number; y: number; tailX: number; tailY: number }> }> = {
  "s2-p1": { placements: { 0: { x: 0.27, y: 0.13, tailX: 0.71, tailY: 0.3 }, 1: { x: 0.29, y: 0.36, tailX: 0.7, tailY: 0.34 } } },
  "s2-p2": { placements: { 0: { x: 0.3, y: 0.42, tailX: 0.55, tailY: 0.3 } } },
  "s3-p3": { placements: { 0: { x: 0.3, y: 0.44, tailX: 0.47, tailY: 0.2 } } },
  "s3-p4": { placements: { 0: { x: 0.3, y: 0.52, tailX: 0.5, tailY: 0.26 } } },
  "s4-p2": { framing: { x: 0.5, y: 0.12, zoom: 1 } },
  "s5-p3": { placements: { 0: { x: 0.3, y: 0.5, tailX: 0.5, tailY: 0.3 } } },
};

/** The owner-approved anchor render (Prompt 7), as the character's legacy anchor if none is set. */
function withAnchor<C extends { id: string; anchor?: AssetRef | null }>(c: C): C {
  const anchor = assets[`ref:${c.id}:pose:standing relaxed, front view`];
  return anchor && !c.anchor ? { ...c, anchor } : c;
}

const isFlagshipPanel = (id: string) => id.startsWith("proj-the-last-lighthouse-");

export function withCachedArt(sp: Screenplay): Screenplay {
  if (!Object.keys(assets).length) return sp;
  return {
    ...sp,
    characters: sp.characters.map(withAnchor),
    bible: sp.bible ? { ...sp.bible, characters: sp.bible.characters.map(withAnchor) } : sp.bible,
    scenes: sp.scenes.map((s) => ({
      ...s,
      panels: s.panels.map((p) => {
        if (!assets[p.id] || p.art) return p;
        const dir = isFlagshipPanel(p.id) ? FLAGSHIP_DIRECTION[p.id.replace(/^.*-(s\d+-p\d+)$/, "$1")] : undefined;
        const framingDefault = !p.framing || (p.framing.x === 0.5 && p.framing.y === 0.5 && p.framing.zoom === 1);
        return {
          ...p,
          art: assets[p.id],
          framing: dir?.framing && framingDefault ? dir.framing : p.framing,
          dialogue: p.dialogue.map((d, i) => (dir?.placements?.[i] && !d.placement ? { ...d, placement: dir.placements[i] } : d)),
        };
      }),
    })),
  };
}

/** The approved front-cover render for the flagship (null for other projects). */
export function coverAssetFor(sp: Screenplay): AssetRef | null {
  return sp.scenes[0]?.panels[0] && isFlagshipPanel(sp.scenes[0].panels[0].id) ? (assets["cover:front"] ?? null) : null;
}

/** True when the flagship has genuine cached GPU art to show. */
export const hasCachedFlagshipArt = Object.keys(assets).some((k) => k.startsWith("proj-the-last-lighthouse"));
