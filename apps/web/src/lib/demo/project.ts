import type { Screenplay } from "../contracts";
import { directStory } from "../engines/storyDirector";
import { DEMO_STORY } from "./story";

/** Hand-art-directed DNA for the showcase cast (overrides deterministic defaults). */
const DNA_OVERRIDES: Record<string, Partial<Screenplay["characters"][number]>> = {
  "char-wren": {
    role: "protagonist",
    dna: {
      seed: 41207,
      age: "teen",
      build: "small and quick",
      face: "round face, freckles, determined brows",
      hair: "short copper bob with a pencil tucked behind one ear",
      eyes: "storm grey",
      skin: "pale freckled skin",
      outfit: "oversized mustard cartographer's coat with rolled sleeves, map satchel",
      accessories: ["brass compass necklace", "ink-stained fingers"],
      silhouette: "small figure, big coat, satchel strap across chest",
      palette: ["#2B3A55", "#E8B04B", "#C1432E", "#F4EFE6"],
      expression: "curious and determined",
    },
    voice: { kokoroVoice: "af_heart", speed: 1.02, pitch: 1.15 },
  },
  "char-ember": {
    role: "creature",
    dna: {
      seed: 77011,
      age: "ageless",
      build: "fox-sized clockwork automaton",
      face: "pointed brass muzzle, visible gears at the cheeks",
      hair: "none",
      eyes: "glowing amber",
      skin: "polished copper plates with riveted seams",
      outfit: "none",
      accessories: ["segmented brass tail", "tiny key in its back"],
      silhouette: "fox silhouette with oversized ears and long curled tail",
      palette: ["#7A4A22", "#D97B3B", "#FFD27A", "#2A1D14"],
      expression: "alert",
    },
    voice: { kokoroVoice: "bm_george", speed: 1.08, pitch: 0.8 },
  },
  "char-sorrel": {
    role: "support",
    dna: {
      seed: 90613,
      age: "middle-aged",
      build: "tall and lean",
      face: "angular face, scar across left eyebrow, kind eyes",
      hair: "long silver hair tied back",
      eyes: "sea green",
      skin: "deep umber skin",
      outfit: "frayed navy sky-captain's greatcoat with tarnished gold epaulettes",
      accessories: ["unlit lamplighter's pole"],
      silhouette: "tall figure, long flaring coat, pole over shoulder",
      palette: ["#202A44", "#B8C4D6", "#C9A227", "#F6F1E7"],
      expression: "weary but warm",
    },
    voice: { kokoroVoice: "bf_emma", speed: 0.95, pitch: 0.92 },
  },
};

export function buildDemoScreenplay(): Screenplay {
  const sp = directStory(DEMO_STORY);
  sp.id = "showcase-lantern-cartographer";
  sp.logline = "A young mapmaker discovers her floating city's lanterns burn on memory — and the dark is eating the streets nobody remembers.";
  const titles = ["The Floating City", "Into the Underlanes", "The Keeper in the Dark", "The Heart Lantern", "Written Down"];
  sp.scenes = sp.scenes.map((s, i) => ({ ...s, title: titles[i] ?? s.title }));
  sp.characters = sp.characters.map((c) => {
    const o = DNA_OVERRIDES[c.id];
    return o ? { ...c, ...o, dna: { ...c.dna, ...o.dna }, voice: { ...c.voice, ...o.voice } } : c;
  });
  return sp;
}
