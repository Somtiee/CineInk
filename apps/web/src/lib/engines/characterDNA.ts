import type { Character, CharacterDNA, VoiceSpec } from "../contracts";
import { hashString, mulberry32, slug } from "./util";

const HAIR = ["short copper bob", "long black braid", "messy silver curls", "cropped indigo undercut", "wavy auburn ponytail", "close-shaved dark hair"];
const EYES = ["amber", "storm grey", "deep brown", "sea green", "violet", "hazel"];
const SKIN = ["warm brown skin", "pale freckled skin", "olive skin", "deep umber skin", "golden tan skin"];
const BUILD = ["wiry", "sturdy", "tall and lean", "small and quick", "broad-shouldered"];
const OUTFIT = ["patched travel coat with brass buttons", "high-collared navy jacket", "ink-stained work apron over a linen shirt", "long weathered greatcoat", "layered scarf and fingerless gloves"];
const PALETTES = [
  ["#2B3A55", "#E8B04B", "#C1432E", "#F4EFE6"],
  ["#1F2933", "#52D1DC", "#9A6FB0", "#EDE7DC"],
  ["#3B2F2F", "#D97B3B", "#7FA36B", "#F2E6CF"],
  ["#202A44", "#B8C4D6", "#E0563A", "#F6F1E7"],
];
const KOKORO_VOICES = ["af_heart", "af_bella", "am_michael", "bf_emma", "bm_george", "am_fenrir"];

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

/** Deterministic default DNA from a name — same name always yields same DNA. */
export function generateDNA(name: string, species = "human"): CharacterDNA {
  const seed = hashString(`${name}|${species}`) % 2_147_483_647;
  const rng = mulberry32(seed);
  const human = species.toLowerCase() === "human";
  return {
    seed,
    age: human ? pick(rng, ["teen", "young adult", "adult", "middle-aged", "elder"]) : "ageless",
    build: pick(rng, BUILD),
    face: human ? pick(rng, ["round face, soft jaw", "sharp cheekbones", "heart-shaped face", "angular face, strong brow"]) : `${species} features`,
    hair: human ? pick(rng, HAIR) : "none",
    eyes: pick(rng, EYES),
    skin: human ? pick(rng, SKIN) : `${species} body`,
    outfit: human ? pick(rng, OUTFIT) : "none",
    accessories: [],
    silhouette: human ? "distinct readable silhouette" : `small ${species} silhouette`,
    palette: pick(rng, PALETTES),
    expression: "determined",
  };
}

export function defaultVoice(name: string): VoiceSpec {
  const rng = mulberry32(hashString(`voice|${name}`));
  return { kokoroVoice: pick(rng, KOKORO_VOICES), speed: 1, pitch: 0.9 + rng() * 0.3 };
}

export function makeCharacter(name: string, species: string, role: Character["role"]): Character {
  return {
    id: `char-${slug(name)}`,
    name,
    role: species.toLowerCase() === "human" ? role : "creature",
    species,
    dna: generateDNA(name, species),
    voice: defaultVoice(name),
    anchor: null,
    ...EMPTY_DNA_EXTRAS,
  };
}

/** Defaults for the Prompt-5 Character DNA fields (references, outfits, versions, lock). */
export const EMPTY_DNA_EXTRAS = {
  distinguishing: [] as string[],
  references: [],
  anchorReferenceId: null,
  outfits: [],
  activeOutfitId: null,
  version: 1,
  versions: [],
  locked: false,
} satisfies Partial<Character>;

/** Compact identity phrase used by the Art Director. Order matters for CLIP weighting. */
export function dnaPhrase(c: Character): string {
  const d = c.dna;
  if (c.species.toLowerCase() !== "human") {
    return [`${c.name} the ${c.species}`, d.build, `${d.eyes} eyes`, ...d.accessories].filter(Boolean).join(", ");
  }
  return [`${c.name}, ${d.age} ${c.species}`, d.build, d.hair, `${d.eyes} eyes`, d.skin, d.outfit, ...d.accessories]
    .filter((s) => s && s !== "none")
    .join(", ");
}
