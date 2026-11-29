/**
 * Production Bible builder + Art Director integration helpers.
 *
 * The bible is the locked source of truth for the Art Director. When a scene
 * compiles a render prompt, the panel's character ids resolve to BibleCharacters
 * (not to live-edited screenplay characters) so independent panel renders stay
 * visually consistent even if a user edits a character mid-production.
 */
import type { ArtStyle, BibleCharacter, Character, Environment, ProductionBible, Scene, Screenplay } from "../contracts";
import { dnaPhrase } from "./characterDNA";
import { slug } from "./util";

/** Deterministic locked phrase per character. Used verbatim as the identity line. */
function lockedPhrase(c: Character): string {
  return dnaPhrase(c);
}

/** Collapse related scenes into reusable environments by location. */
function extractEnvironments(scenes: Scene[]): Environment[] {
  const seen = new Map<string, Environment>();
  for (const s of scenes) {
    const key = s.location.toLowerCase();
    const existing = seen.get(key);
    if (existing) {
      // Merge palettes (no duplicates) and props.
      for (const h of s.palette) if (!existing.palette.includes(h)) existing.palette.push(h);
      continue;
    }
    seen.set(key, {
      id: `env-${slug(s.location)}`,
      name: s.location,
      summary: s.environment || s.summary,
      palette: [...s.palette].slice(0, 6),
      lighting: s.lighting,
      props: [],
    });
  }
  return [...seen.values()];
}

export interface BibleOptions {
  audience: ProductionBible["audience"];
  illustrationStyle: ArtStyle;
  cameraRules?: string[];
  lightingRules?: string[];
  continuityRules?: string[];
  propsCatalog?: string[];
}

export function buildBible(sp: Screenplay, opts: BibleOptions): ProductionBible {
  // structuredClone: the Bible is a snapshot. Sharing the dna object with the live
  // cast would let draft edits silently change the "locked" identity.
  const characters: BibleCharacter[] = sp.characters.map((c) => ({
    ...structuredClone(c),
    lockedPhrase: lockedPhrase(c),
    continuity: [
      `Always distinguishable silhouette: ${c.dna.silhouette}`,
      `Palette: ${c.dna.palette.join(", ")}`,
      ...(c.anchor ? ["Use the reference-sheet anchor via IP-Adapter."] : []),
    ],
  }));
  return {
    version: 1,
    synopsis: sp.synopsis || sp.logline,
    audience: opts.audience,
    illustrationStyle: opts.illustrationStyle,
    characters,
    environments: extractEnvironments(sp.scenes),
    cameraRules: opts.cameraRules ?? [
      "Open each scene on an establishing shot.",
      "Push in for emotional beats; pan for travel; hold for dialogue.",
      "Keep eyeline continuity across shot/reverse-shot pairs.",
    ],
    lightingRules: opts.lightingRules ?? [
      "Warm lantern/firelight versus cool ambient.",
      "Match each scene's time of day; do not introduce midday sun in night scenes.",
    ],
    continuityRules: opts.continuityRules ?? [
      "Character silhouette and palette must match the locked phrase.",
      "Original characters only — no real people and no franchise characters.",
    ],
    propsCatalog: opts.propsCatalog ?? [],
    locked: false,
  };
}

/** Lock the bible — the Art Director now refuses to drift from these values. */
export function lockBible(b: ProductionBible): ProductionBible {
  return { ...b, locked: true };
}

/** Resolve a character id against the bible (falls back to the screenplay cast). */
export function resolveBibleCharacter(sp: Screenplay, characterId: string): BibleCharacter | Character | undefined {
  return sp.bible?.characters.find((c) => c.id === characterId) ?? sp.characters.find((c) => c.id === characterId);
}

/** Resolve the environment for a scene, if the bible has one. */
export function resolveEnvironment(sp: Screenplay, scene: Scene): Environment | undefined {
  if (!sp.bible) return undefined;
  const key = scene.location.toLowerCase();
  return sp.bible.environments.find((e) => e.name.toLowerCase() === key || e.id === `env-${slug(scene.location)}`);
}

/** Simple character-coverage validation: every panel character id must exist in the bible. */
export function validateCoverage(sp: Screenplay): { ok: boolean; missing: string[] } {
  if (!sp.bible) return { ok: true, missing: [] };
  const known = new Set(sp.bible.characters.map((c) => c.id));
  const missing = new Set<string>();
  for (const s of sp.scenes) for (const p of s.panels) for (const id of p.characterIds) if (!known.has(id)) missing.add(id);
  return { ok: missing.size === 0, missing: [...missing] };
}
