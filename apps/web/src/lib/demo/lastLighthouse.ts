/**
 * Flagship production: THE LAST LIGHTHOUSE.
 *
 * Original story written for CINEINK — two explorers, a mysterious lighthouse on a storm-lit
 * headland, an uplifting discovery. Characters, environments, palette and camera direction
 * are locked in the attached Production Bible so every panel render uses the same source of
 * truth and cannot drift between scenes.
 */
import type { Character, ProductionBible, Screenplay, StoryInput } from "../contracts";
import { directStory } from "../engines/storyDirector";
import { lockBible } from "../engines/productionBible";
import { ART_STYLES } from "../engines/styles";

export const LAST_LIGHTHOUSE_STORY: StoryInput = {
  title: "The Last Lighthouse",
  genre: "coastal adventure",
  tone: "hopeful, atmospheric",
  targetScenes: 5,
  audience: "all-ages",
  illustrationStyle: "ink-lantern",
  format: "motion",
  targetDurationSec: 110,
  cast: [
    { name: "Nell", species: "human" },
    { name: "Perch", species: "human" },
  ],
  text: `A grey tide retreats and Blackcomb Cove exhales. Two explorers pick their way across the slick rocks: Nell Varro, a salvage cartographer with salt-cracked knuckles, and her partner Perch Olin, who carries a brass hand-lantern that will not light.

"The maps say there was never a lighthouse here," Nell said, tightening the strap of her oilskin coat. "Yet here are its bones."
"The sea knows better than cartographers," Perch answered, tapping the stubborn lantern.

They climb a cliffside stair worn soft by a hundred storms. At the top, the lighthouse stands black against a slate sky, its lamp room shattered, its door hanging open. Gulls wheel around it like scraps of paper caught in a draught.

Inside, moss has eaten most of the stair. Nell unrolls a ragged chart and lays it across a toppled lectern. Perch kneels by a cold hearth and finds, half-buried in ash, a small clockwork fish and a logbook with the last three pages torn out.
"A keeper lived here," Perch said quietly.
"And something happened on the last page," Nell replied.

At the top of the tower the lamp mechanism is intact — only the prism is missing. Perch sets the clockwork fish on the gears and it ticks, once, twice, as if remembering. Nell holds up the brass lantern. Its flame finally takes, slow and gold, and the prism reassembles itself out of the sea-light slanting through the broken windows.

A beam lances out across the cove. In the dark water below, a line of answering lamps blinks on — a hidden fishing village under the headland, not lost after all. Nell laughs, surprised to find herself crying. Perch raises the lantern in salute.
"Nothing is ever the last of anything," Perch said.
And the keeper's logbook, in Nell's hand, flips to its torn pages — and finishes writing itself in warm, patient ink.`,
};

// Cast overrides give the story visually distinct, locked identities.
const CAST_OVERRIDES: Record<string, Partial<Character>> = {
  "char-nell": {
    role: "protagonist",
    dna: {
      seed: 55120,
      age: "mid-30s",
      presentation: "woman",
      build: "wiry, weathered",
      face: "angular face, sun-lined around the eyes",
      hair: "braided dark auburn hair, salt-stained ends",
      eyes: "storm grey",
      skin: "olive skin, freckled",
      outfit: "long oilskin coat over a thick cable-knit jumper, canvas trousers and heavy boots",
      accessories: ["salvage cartographer's rolled chart", "leather tool belt", "silver whistle on a cord"],
      silhouette: "tall figure with a long coat flaring at the hem, chart tube over one shoulder",
      palette: ["#2B3D52", "#D9A05A", "#9A4A3A", "#F2E9DB"],
      expression: "determined, searching",
    },
    voice: { kokoroVoice: "bf_emma", speed: 1, pitch: 1.05 },
  },
  "char-perch": {
    role: "deuteragonist",
    dna: {
      seed: 90340,
      age: "late-20s",
      presentation: "Black man",
      build: "compact, steady",
      face: "round face, broken nose healed askew, soft smile",
      hair: "short tightly curled black hair, close-cropped beard",
      eyes: "warm brown",
      skin: "dark brown skin, deep umber undertone",
      outfit: "patched fisherman's jumper, waxed canvas apron over trousers, sturdy boots",
      accessories: ["brass hand-lantern (initially unlit)", "folding knife on a brass chain", "wax notebook in a chest pocket"],
      silhouette: "shorter figure with a wide stance, arm raised holding a lantern",
      palette: ["#3A2A22", "#C9872C", "#5C7A5F", "#F3E7CE"],
      expression: "quiet, attentive",
    },
    voice: { kokoroVoice: "bm_george", speed: 0.98, pitch: 0.95 },
  },
};

const ENVIRONMENTS = [
  {
    id: "env-blackcomb-cove",
    name: "Blackcomb Cove",
    summary: "A black-stone cove below towering cliffs at low tide, kelp-draped rocks and tidepools glowing faintly, the sea retreating in long slow lines",
    palette: ["#2A3540", "#0E1119", "#5D6C66", "#A08056", "#F2E9DB"],
    lighting: "pre-storm silver light, overcast grey sky with pale slivers of break",
    props: ["tidepools", "driftwood", "kelp strands", "gull feathers"],
  },
  {
    id: "env-cliffside-stair",
    name: "Cliffside Stair",
    summary: "A storm-worn switchback stair cut into dark basalt, wind-bent grass and salt crystals on the steps, rails rusted to lace",
    palette: ["#1F2A33", "#3A4149", "#8C9A94", "#DFC27A", "#F2E9DB"],
    lighting: "slate sky with wind-driven spray, backlight through torn clouds",
    props: ["rusted railings", "wind-bent grass", "scoured stone"],
  },
  {
    id: "env-the-last-lighthouse",
    name: "The Last Lighthouse",
    summary: "A derelict stone lighthouse with shattered lamp room and door hanging open, moss eating the spiral stair, a cold hearth and toppled lectern",
    palette: ["#15181F", "#2D3540", "#726050", "#C98B4B", "#F6ECD2"],
    lighting: "diffuse grey daylight through broken windows, long interior shadows, flecks of sea-light",
    props: ["toppled lectern", "ragged chart", "moss-covered stair", "cold hearth", "clockwork fish", "keeper's logbook"],
  },
  {
    id: "env-lamp-room",
    name: "The Lamp Room",
    summary: "The top of the tower with its intact copper mechanism and empty prism cradle, panes of salt-crystalled glass, the sea in every direction",
    palette: ["#101523", "#2C3A52", "#C9882D", "#E9C977", "#F6ECD2"],
    lighting: "ingot-gold light from a reassembling prism catches the brass gears",
    props: ["copper gears", "empty prism cradle", "sea-glass panes"],
  },
  {
    id: "env-cove-at-night",
    name: "Cove at Twilight",
    summary: "The cove below the lighthouse revealed at dusk: a hidden fishing village strung along the dark water, lamps answering the lighthouse beam",
    palette: ["#0F1428", "#2A3A54", "#C0803A", "#E5C27B", "#F6ECD2"],
    lighting: "amber dusk with a single long golden beam across dark water, village lamps blinking on",
    props: ["anchored boats", "lamp-posts on pilings", "wave crests"],
  },
];

const BIBLE_RULES = {
  cameraRules: [
    "Open Scene 1 on a slow establishing shot of the cove; end Scene 5 on a pull-out revealing the beam across the water.",
    "Use medium two-shots for Nell and Perch together; shot/reverse-shot for dialogue inside the lighthouse.",
    "Push in on Perch for the lantern beat and on Nell for the beam-reveal beat.",
    "Keep eyeline continuity: Nell looks right-of-frame at Perch; Perch looks left-of-frame at Nell.",
  ],
  lightingRules: [
    "Overcast silver for the exterior day scenes; gold-warm only once the prism is lit.",
    "Interior of the lighthouse is cold slate until the lamp reassembles.",
    "Final dusk scene uses a single long golden beam against deep navy water; village lamps are small ember points.",
  ],
  continuityRules: [
    "Nell wears the oilskin coat and carries a rolled chart in every scene.",
    "Perch carries the brass hand-lantern in every scene (unlit until Scene 4).",
    "The clockwork fish appears only in Scenes 3 onward.",
    "Original characters only — no real people, no franchise references.",
    "Water is dark basalt-black, never tropical blue, even at dusk.",
  ],
  propsCatalog: ["rolled chart", "brass hand-lantern", "clockwork fish", "keeper's logbook", "copper lamp gears", "oilskin coat", "fisherman's jumper"],
} as const;

/** Build the showcase screenplay with locked bible. */
export function buildLastLighthouseScreenplay(): Screenplay {
  const sp = directStory(LAST_LIGHTHOUSE_STORY);
  sp.id = "showcase-last-lighthouse";
  sp.title = "The Last Lighthouse";
  sp.logline = "Two explorers find a lighthouse that shouldn't exist — and a hidden village that no one mapped.";
  sp.synopsis =
    "Nell Varro and Perch Olin, salvage cartographers, chart a coast that is supposed to be empty and find the ruin of a lighthouse the maps never recorded. Inside, a keeper's logbook and a clockwork fish lead them to the broken lamp at the top of the tower. When they coax the light back on, its beam reveals a hidden fishing village in the water below — proof that nothing is ever the last of anything.";

  // Apply locked overrides onto the generated characters.
  sp.characters = sp.characters.map((c) => {
    const o = CAST_OVERRIDES[c.id];
    if (!o) return c;
    return { ...c, ...o, dna: { ...c.dna, ...(o.dna ?? {}) }, voice: { ...c.voice, ...(o.voice ?? {}) } };
  });

  // Hand-crafted scene titles (overrides defaults from the Story Director).
  const titles = ["Blackcomb Cove", "The Stair", "Inside the Keeper's Room", "The Lamp Returns", "A Thousand Answers"];
  const todByScene: Screenplay["scenes"][number]["timeOfDay"][] = ["day", "day", "day", "day", "dusk"];
  sp.scenes = sp.scenes.map((s, i) => ({
    ...s,
    title: titles[i] ?? s.title,
    location: ENVIRONMENTS[i]?.name ?? s.location,
    timeOfDay: todByScene[i] ?? s.timeOfDay,
    lighting: ENVIRONMENTS[i]?.lighting ?? s.lighting,
    environment: ENVIRONMENTS[i]?.summary ?? s.environment,
    palette: ENVIRONMENTS[i]?.palette ?? s.palette,
    approved: true, // the flagship is shipped pre-approved
  }));

  // Freshly rebuild the bible so our overrides are reflected, then lock it.
  const style = ART_STYLES.find((x) => x.id === "ink-lantern") ?? sp.style;
  const bible: ProductionBible = {
    version: 1,
    synopsis: sp.synopsis,
    audience: "all-ages",
    illustrationStyle: style,
    characters: sp.characters.map((c) => ({
      ...structuredClone(c),
      lockedPhrase: [
        `${c.name}, ${c.dna.age}, ${c.dna.build}`,
        c.dna.hair,
        `${c.dna.eyes} eyes`,
        c.dna.skin,
        c.dna.outfit,
        ...(c.dna.accessories ?? []),
      ].filter(Boolean).join(", "),
      continuity: [
        `Silhouette: ${c.dna.silhouette}.`,
        `Palette: ${c.dna.palette.join(", ")}.`,
        ...(c.id === "char-nell" ? ["Carries rolled chart; never bare-headed in exterior scenes."] : []),
        ...(c.id === "char-perch" ? ["Carries brass hand-lantern (unlit until Scene 4)."] : []),
      ],
    })),
    environments: ENVIRONMENTS,
    cameraRules: [...BIBLE_RULES.cameraRules],
    lightingRules: [...BIBLE_RULES.lightingRules],
    continuityRules: [...BIBLE_RULES.continuityRules],
    propsCatalog: [...BIBLE_RULES.propsCatalog],
    locked: false,
  };
  sp.bible = lockBible(bible);
  sp.style = style;
  return sp;
}
