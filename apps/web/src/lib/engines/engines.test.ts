import { describe, expect, it } from "vitest";
import { ScreenplaySchema } from "../contracts";
import { buildDemoScreenplay } from "../demo/project";
import { DEMO_STORY } from "../demo/story";
import { checkContent } from "../safety";
import { compileCharacterSheet, compilePanel, estimateTokens } from "./artDirector";
import { generateDNA } from "./characterDNA";
import { hexPaletteHistogram, histogramIntersection } from "./consistency";
import { draftFrameSVG } from "./draftFrame";
import { buildTimeline, cameraTransform, clipAt } from "./motion";
import { detectCast, directStory, segmentScenes } from "./storyDirector";
import { splitSentences } from "./util";

describe("storyDirector", () => {
  const sp = directStory(DEMO_STORY);

  it("produces a valid screenplay with the requested scene count", () => {
    expect(ScreenplaySchema.safeParse(sp).success).toBe(true);
    expect(sp.scenes).toHaveLength(5);
    for (const s of sp.scenes) expect(s.panels.length).toBeGreaterThanOrEqual(1);
    for (const s of sp.scenes) expect(s.panels.length).toBeLessThanOrEqual(5);
  });

  it("attributes dialogue to the right speakers", () => {
    const lines = sp.scenes.flatMap((s) => s.panels.flatMap((p) => p.dialogue)).filter((d) => d.kind === "speech");
    const by = (t: string) => lines.find((l) => l.text.startsWith(t))?.characterId;
    expect(by("Another street gone")).toBe("char-wren");
    expect(by("Then we find out")).toBe("char-ember"); // "the fox said"
    expect(by("You should not be down here")).toBe("char-sorrel");
    expect(by("Every city needs someone")).toBe("char-sorrel");
  });

  it("opens on an establishing shot and ends at dawn", () => {
    expect(sp.scenes[0].panels[0].shot).toBe("establishing");
    expect(sp.scenes.at(-1)!.timeOfDay).toBe("dawn");
  });

  it("is deterministic", () => {
    expect(directStory(DEMO_STORY)).toEqual(sp);
  });

  it("segments to exactly n scenes for 4..6", () => {
    for (const n of [4, 5, 6]) expect(segmentScenes(DEMO_STORY.text, n)).toHaveLength(n);
  });

  it("detects a cast when none is given", () => {
    const names = detectCast(DEMO_STORY.text).map((c) => c.name);
    expect(names).toContain("Wren");
    expect(names).toContain("Sorrel");
  });

  it("keeps quotes attached when splitting sentences", () => {
    expect(splitSentences('"Hi there." she said. Then left.')).toEqual(['"Hi there." she said.', "Then left."]);
  });
});

describe("Character DNA", () => {
  it("is deterministic per name", () => {
    expect(generateDNA("Kai")).toEqual(generateDNA("Kai"));
    expect(generateDNA("Kai").seed).not.toBe(generateDNA("Lio").seed);
  });
});

describe("artDirector", () => {
  const sp = buildDemoScreenplay();
  const scene = sp.scenes[1];
  const panel = scene.panels.find((p) => p.characterIds.length)!;
  const c = compilePanel(sp, scene, panel);

  // Prompt 5: content goes to SDXL encoder 1 (prompt), look goes to encoder 2 (prompt2).
  it("splits content and style across the two SDXL encoders, shot first", () => {
    expect(c.request.prompt.startsWith(c.sections[0].text)).toBe(true);
    expect(c.sections[0].label).toBe("Shot");
    // Encoder 2 (bigG, pooled) gets the shot + subject first, then the style (Prompt 7 GPU finding).
    expect(c.request.prompt2?.startsWith(c.sections[0].text)).toBe(true);
    expect(c.request.prompt2).toContain(sp.style.medium.split(",")[0]);
    const labels = c.sections.map((s) => s.label);
    expect(labels).toEqual(expect.arrayContaining(["Shot", "Subject", "Medium", "Lighting"]));
    expect(c.request.steps).toBeLessThanOrEqual(30);
    expect(c.request.width % 64).toBe(0);
    expect(c.request.height % 64).toBe(0);
    expect(c.request.negative).toMatch(/nsfw/);
    expect(`${c.request.negative} ${c.request.negative2}`).toMatch(/speech bubble/);
  });

  it("uses IP-Adapter only when an anchor exists", () => {
    expect(c.request.ipAdapterImageUrl).toBeNull();
    const anchor = { url: "/a.png", kind: "image" as const, provenance: { source: "mock" as const, provider: "mock", createdAt: "x" } };
    // The Art Director resolves characters via the Bible, so set the anchor there too.
    const withAnchor = {
      ...sp,
      characters: sp.characters.map((ch) => ({ ...ch, anchor })),
      bible: sp.bible ? { ...sp.bible, characters: sp.bible.characters.map((bc) => ({ ...bc, anchor })) } : sp.bible,
    };
    expect(compilePanel(withAnchor, scene, panel).request.ipAdapterScale).toBeGreaterThan(0);
  });

  it("character sheet seed is derived from the DNA seed and is reproducible", () => {
    const a = compileCharacterSheet(sp, sp.characters[0]);
    const b = compileCharacterSheet(sp, sp.characters[0]);
    expect(a.seed).toBe(b.seed);
    const other = { ...sp.characters[0], dna: { ...sp.characters[0].dna, seed: sp.characters[0].dna.seed + 1 } };
    expect(compileCharacterSheet(sp, other).seed).not.toBe(a.seed);
  });

  it("estimates CLIP tokens pessimistically (commas and long words cost extra)", () => {
    expect(estimateTokens("a b c d e f g h i j")).toBe(10);
    expect(estimateTokens("cinematic, illustration")).toBeGreaterThanOrEqual(5);
  });
});

describe("safety", () => {
  it("allows the demo story", () => expect(checkContent(DEMO_STORY.text).ok).toBe(true));
  it("blocks explicit content", () => expect(checkContent("a nude scene").ok).toBe(false));
  it("blocks franchise characters and real people", () => {
    expect(checkContent("Batman visits the city").ok).toBe(false);
    expect(checkContent("Taylor Swift sings").ok).toBe(false);
  });
});

describe("consistency heuristic", () => {
  it("scores identical palettes as 1 and disjoint as 0", () => {
    const a = hexPaletteHistogram(["#000000", "#ffffff"]);
    expect(histogramIntersection(a, a)).toBeCloseTo(1);
    expect(histogramIntersection(a, hexPaletteHistogram(["#ff0000", "#00ff00"]))).toBe(0);
  });
});

describe("motion", () => {
  const sp = buildDemoScreenplay();
  const { clips, duration } = buildTimeline(sp);
  it("covers every panel contiguously", () => {
    expect(clips.length).toBe(sp.scenes.reduce((n, s) => n + s.panels.length, 0));
    for (let i = 1; i < clips.length; i++) expect(clips[i].start).toBeCloseTo(clips[i - 1].end);
    expect(duration).toBeGreaterThan(30);
    expect(clipAt(clips, duration + 5)).toBe(clips.at(-1));
  });
  it("push-in zooms in over time", () => {
    expect(cameraTransform("push-in", 1).scale).toBeGreaterThan(cameraTransform("push-in", 0).scale);
  });
});

describe("draft frame", () => {
  it("renders a well-formed SVG", () => {
    const sp = buildDemoScreenplay();
    const svg = draftFrameSVG(sp.scenes[0], sp.scenes[0].panels[0], sp.characters);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});
