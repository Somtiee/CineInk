import { describe, expect, it } from "vitest";
import { ProductionBibleSchema, ScreenplaySchema } from "../contracts";
import { buildBible, lockBible, resolveBibleCharacter, resolveEnvironment, validateCoverage } from "./productionBible";
import { directStory } from "./storyDirector";
import { buildLastLighthouseScreenplay, LAST_LIGHTHOUSE_STORY } from "../demo/lastLighthouse";
import { compilePanel } from "./artDirector";

describe("Production Bible", () => {
  it("buildBible produces a valid bible with locked phrases for every character", () => {
    const sp = directStory({ ...LAST_LIGHTHOUSE_STORY, targetScenes: 4 });
    const bible = buildBible(sp, { audience: "all-ages", illustrationStyle: sp.style });
    const r = ProductionBibleSchema.safeParse(bible);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
    for (const c of bible.characters) expect(c.lockedPhrase.length).toBeGreaterThan(5);
  });

  it("lockBible flips the locked flag", () => {
    const sp = directStory(LAST_LIGHTHOUSE_STORY);
    const bible = buildBible(sp, { audience: "all-ages", illustrationStyle: sp.style });
    expect(bible.locked).toBe(false);
    expect(lockBible(bible).locked).toBe(true);
  });

  it("deduplicates environments across repeating locations", () => {
    const sp = directStory(LAST_LIGHTHOUSE_STORY);
    sp.scenes[1].location = sp.scenes[0].location; // force a repeat
    const bible = buildBible(sp, { audience: "all-ages", illustrationStyle: sp.style });
    const names = bible.environments.map((e) => e.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("validateCoverage flags unknown character ids on panels", () => {
    const sp = directStory(LAST_LIGHTHOUSE_STORY);
    sp.bible = buildBible(sp, { audience: "all-ages", illustrationStyle: sp.style });
    expect(validateCoverage(sp).ok).toBe(true);
    sp.scenes[0].panels[0].characterIds = ["char-unknown"];
    const r = validateCoverage(sp);
    expect(r.ok).toBe(false);
    expect(r.missing).toContain("char-unknown");
  });

  it("resolves bible characters and environments", () => {
    const sp = buildLastLighthouseScreenplay();
    const nell = resolveBibleCharacter(sp, "char-nell");
    expect(nell && "lockedPhrase" in nell).toBe(true);
    // Scene 3 location is "The Last Lighthouse" (per the hand-crafted overrides),
    // which exists verbatim in the bible environment catalogue.
    const env = resolveEnvironment(sp, sp.scenes[2]);
    expect(env?.name).toBe("The Last Lighthouse");
    expect(sp.bible?.environments.length).toBeGreaterThanOrEqual(4);
  });
});

describe("Last Lighthouse flagship", () => {
  const sp = buildLastLighthouseScreenplay();

  it("has a locked bible with the two explorers and the environments shipped with the app", () => {
    expect(sp.bible?.locked).toBe(true);
    const ids = sp.bible!.characters.map((c) => c.id).sort();
    expect(ids).toEqual(["char-nell", "char-perch"]);
    expect(sp.bible!.environments.length).toBeGreaterThanOrEqual(4);
  });

  it("every panel character id is defined in the Bible", () => {
    expect(validateCoverage(sp).ok).toBe(true);
  });

  it("ships with scenes pre-approved and a synopsis", () => {
    expect(sp.synopsis.length).toBeGreaterThan(40);
    for (const s of sp.scenes) expect(s.approved).toBe(true);
  });

  it("the Art Director uses the locked phrase, not the free-text cast", () => {
    // Overwrite the character's free-text hair so only the bible phrase survives if used.
    sp.characters[0].dna.hair = "DRIFT-HAIR-SENTINEL";
    // A solo Nell panel at medium/wide distance (group shots deliberately omit hair).
    const solo = (p: (typeof sp.scenes)[number]["panels"][number]) => p.characterIds.length === 1 && p.characterIds[0] === "char-nell" && p.shot !== "establishing";
    const sceneWithNell = sp.scenes.find((s) => s.panels.some(solo))!;
    const panel = sceneWithNell.panels.find(solo)!;
    const c = compilePanel(sp, sceneWithNell, panel);
    expect(c.request.prompt).not.toMatch(/DRIFT-HAIR-SENTINEL/);
    // Nell's locked identity line should contain her locked hair description.
    expect(c.request.prompt).toMatch(/braided dark auburn hair/i);
  });

  it("validates against the Screenplay schema with the new scene fields", () => {
    const r = ScreenplaySchema.safeParse(sp);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });
});

describe("Story Director structured outputs", () => {
  it("emits environment, lighting, palette, continuity and duration per scene", () => {
    const sp = directStory({
      title: "Structured Test",
      text: "Mira climbs a cliffside stair to a windswept lighthouse at dusk.\n\n\"The maps lie,\" Mira said.\n\nShe steps inside.",
      genre: "mystery",
      tone: "quiet",
      targetScenes: 4,
      cast: [{ name: "Mira", species: "human" }],
    });
    for (const s of sp.scenes) {
      expect(typeof s.environment).toBe("string");
      expect(typeof s.lighting).toBe("string");
      expect(Array.isArray(s.palette)).toBe(true);
      expect(Array.isArray(s.continuity)).toBe(true);
      expect(typeof s.estimatedDurationSec).toBe("number");
      expect(s.approved).toBe(false);
    }
    expect(sp.bible).not.toBeNull();
    expect(sp.synopsis.length).toBeGreaterThan(0);
  });

  it("respects targetDurationSec by scaling panel durations", () => {
    const text =
      "A long morning on the headland. The sea shows every colour. Nell climbs the long stair step by step, pausing often.\n\nAt the top she unrolls her chart. \"The maps lie,\" Nell said. \"But I can draw it again.\"\n\n\"Then draw it true,\" Perch said, lantern held high.\n\nTogether they step inside. Light comes slow, and then all at once.";
    const base = directStory({
      title: "Scale test",
      text,
      genre: "adventure",
      tone: "hopeful",
      targetScenes: 4,
      cast: [
        { name: "Nell", species: "human" },
        { name: "Perch", species: "human" },
      ],
    });
    const stretched = directStory({
      title: "Scale test",
      text,
      genre: "adventure",
      tone: "hopeful",
      targetScenes: 4,
      cast: [
        { name: "Nell", species: "human" },
        { name: "Perch", species: "human" },
      ],
      targetDurationSec: 30,
    });
    const total = (sp: { scenes: { estimatedDurationSec: number }[] }) => sp.scenes.reduce((n, s) => n + s.estimatedDurationSec, 0);
    expect(total(base)).not.toBe(total(stretched));
  });
});
