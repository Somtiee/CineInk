/**
 * Shared sample projects. These live in memory (not in IndexedDB). Opening one
 * into the Studio creates an isolated local COPY on first save, so public
 * visitors never mutate the shared assets other visitors see.
 *
 * Each sample's `kind` field drives UI badging: "flagship" samples carry a
 * locked Production Bible shipped with the app; "example" samples are
 * deterministic in-browser direct runs — clearly labeled as such, never
 * misrepresented as AI-generated.
 */
import type { ProjectRecord, ProjectSettings } from "./db";
import { createFromScreenplay } from "./db";
import { DEMO_STORY } from "./demo/story";
import { buildDemoScreenplay } from "./demo/project";
import { LAST_LIGHTHOUSE_STORY, buildLastLighthouseScreenplay } from "./demo/lastLighthouse";
import { cachedAsset, hasCachedFlagshipArt, withCachedArt } from "./demo/cachedArt";
import { directStory } from "./engines/storyDirector";

export type SampleKind = "flagship" | "example";

export interface Sample {
  id: string; // sample id (prefix "sample-")
  title: string;
  logline: string;
  kind: SampleKind;
  /** Short label shown in the UI to explain how this sample was produced. */
  provenanceNote: string;
  settings: ProjectSettings;
  build(): ProjectRecord;
}

const LAST_LIGHTHOUSE: Sample = {
  id: "sample-last-lighthouse",
  title: "The Last Lighthouse",
  logline: "Two explorers find a lighthouse that shouldn't exist — and a village that no one mapped.",
  kind: "flagship",
  provenanceNote: hasCachedFlagshipArt
    ? "Flagship production · art pre-rendered on Vast.ai (RTX 3090) — cached, human-reviewed."
    : "Flagship production · locked Production Bible shipped with Cineink.",
  settings: { kind: "motion", aspect: "16:9", language: "en", styleId: "ink-lantern", cover: cachedAsset("cover:front")?.url ?? null },
  build() {
    const sp = withCachedArt(buildLastLighthouseScreenplay());
    return createFromScreenplay(LAST_LIGHTHOUSE_STORY, sp, this.settings, { derivedFromSample: this.id });
  },
};

const LANTERN_CARTOGRAPHER: Sample = {
  id: "sample-lantern-cartographer",
  title: "The Lantern Cartographer",
  logline: "A young mapmaker discovers her floating city's lanterns burn on memory.",
  kind: "flagship",
  provenanceNote: "Hand-art-directed example with locked DNA for three characters.",
  settings: { kind: "motion", aspect: "16:9", language: "en", styleId: "ink-lantern", cover: "/art/cover-lantern-cartographer.svg" },
  build() {
    const sp = buildDemoScreenplay();
    return createFromScreenplay(DEMO_STORY, sp, this.settings, { derivedFromSample: this.id });
  },
};

const BRIEF_COMIC: Sample = {
  id: "sample-brief-comic",
  title: "The Brief",
  logline: "Two colleagues try to write a project brief in one evening.",
  kind: "example",
  provenanceNote: "Deterministic in-browser Story Director output — not AI-generated.",
  settings: { kind: "comic", aspect: "page", language: "en", styleId: "manga", cover: null },
  build() {
    const input = {
      title: "The Brief",
      genre: "slice of life",
      tone: "wry",
      targetScenes: 4 as const,
      cast: [
        { name: "Mira", species: "human" },
        { name: "Alder", species: "human" },
      ],
      text: `In the quiet of a Thursday evening, Mira stares at an empty document and a cold cup of tea.\n\n"We cannot send this tomorrow," Mira said. "It is still just a title."\n"Then we write the title better," Alder said, and sat down beside her.\n\nThey write the brief paragraph by paragraph, arguing about verbs and arriving, slowly, at something like the truth.\n\nBy midnight the document has a shape. Mira saves the file and smiles, just a little. "Not bad," she said.`,
    };
    const sp = directStory(input);
    return createFromScreenplay(input, sp, this.settings, { derivedFromSample: this.id });
  },
};

export const SAMPLES: Sample[] = [LAST_LIGHTHOUSE, LANTERN_CARTOGRAPHER, BRIEF_COMIC];

export function findSample(id: string): Sample | undefined {
  return SAMPLES.find((s) => s.id === id);
}
