/**
 * Scene associations and environment/prop continuity for Character DNA.
 * Pure derivations from the screenplay + bible — nothing here is stored.
 */
import type { Character, Screenplay } from "../contracts";
import { identitySource, resolveOutfit } from "./compiler";

export interface Appearance {
  sceneId: string;
  sceneIndex: number;
  sceneTitle: string;
  location: string;
  panelIds: string[];
  outfitText: string;
  outfitOverride: string | null;
  speaks: number;
}

export function characterAppearances(sp: Screenplay, characterId: string): Appearance[] {
  const c = identitySource(sp, characterId);
  if (!c) return [];
  return sp.scenes
    .map((s): Appearance | null => {
      const panels = s.panels.filter((p) => p.characterIds.includes(characterId));
      if (!panels.length) return null;
      return {
        sceneId: s.id,
        sceneIndex: s.index,
        sceneTitle: s.title,
        location: s.location,
        panelIds: panels.map((p) => p.id),
        outfitText: resolveOutfit(c, s).text,
        outfitOverride: s.outfits?.[characterId] ?? null,
        speaks: panels.reduce((n, p) => n + p.dialogue.filter((d) => d.characterId === characterId && d.kind === "speech").length, 0),
      };
    })
    .filter((x): x is Appearance => Boolean(x));
}

function sceneText(sp: Screenplay, sceneIndex: number): string {
  const s = sp.scenes[sceneIndex];
  return [s.summary, s.environment, ...s.continuity, ...s.panels.map((p) => p.action)].join(" ").toLowerCase();
}

/** Key noun of a prop phrase ("brass hand-lantern (initially unlit)" → "lantern"). */
export function propKey(prop: string): string {
  const cleaned = prop.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z\s-]/g, " ").trim();
  const words = cleaned.split(/[\s-]+/).filter((w) => w.length > 2 && !["the", "and", "with", "on", "a"].includes(w));
  return words.at(-1) ?? cleaned;
}

export interface PropRow {
  prop: string;
  key: string;
  owner: string | null;
  /** sceneIndex → mentioned in scene text */
  scenes: boolean[];
}

/** Matrix of props (bible catalog + character accessories) × scenes. */
export function propContinuity(sp: Screenplay, characters?: Character[]): PropRow[] {
  const cast = characters ?? sp.bible?.characters ?? sp.characters;
  const rows: PropRow[] = [];
  const seen = new Set<string>();
  const add = (prop: string, owner: string | null) => {
    const key = propKey(prop);
    if (!key || seen.has(`${owner}|${key}`)) return;
    seen.add(`${owner}|${key}`);
    rows.push({ prop, key, owner, scenes: sp.scenes.map((_, i) => sceneText(sp, i).includes(key)) });
  };
  for (const c of cast) for (const a of c.dna.accessories) add(a, c.name);
  for (const p of sp.bible?.propsCatalog ?? []) add(p, null);
  return rows;
}
