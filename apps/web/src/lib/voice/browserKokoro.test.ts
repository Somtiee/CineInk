import { describe, expect, it } from "vitest";
import { buildLastLighthouseScreenplay } from "../demo/lastLighthouse";
import { applyLexicon, peaksOf, planLines, staleLines, trimSilence, wavBytes } from "./browserKokoro";
import type { VoiceTrack } from "../contracts";

const sp = buildLastLighthouseScreenplay();

describe("browser Kokoro helpers", () => {
  it("plans every speakable line with the cast's locked voices", () => {
    const jobs = planLines(sp);
    const speakable = sp.scenes.flatMap((s) => s.panels.flatMap((p) => p.dialogue.filter((d) => d.kind !== "sfx" && d.text.trim())));
    expect(jobs.length).toBe(speakable.length);
    for (const j of jobs) {
      if (j.kind === "caption") {
        expect(j.speaker).toBe("Narrator");
        expect(j.voice).toBe(sp.voice.narrator.kokoroVoice);
      } else {
        const c = sp.characters.find((x) => x.id === j.characterId)!;
        expect(j.voice).toBe(c.voice.kokoroVoice);
      }
      expect(j.speed).toBeGreaterThanOrEqual(0.5);
      expect(j.speed).toBeLessThanOrEqual(2);
    }
    // Ids match the CPU worker's ids so timelines line up either way.
    expect(jobs[0].id).toMatch(/-d\d+$/);
  });

  it("falls back to an available voice", () => {
    const jobs = planLines(sp, ["af_heart", "bm_lewis"]);
    for (const j of jobs) expect(["af_heart", "bm_lewis"]).toContain(j.voice);
  });

  it("applies respellings, not IPA", () => {
    expect(applyLexicon("Blackcomb Cove at dusk", [{ word: "Blackcomb", say: "Black-combe" }])).toBe("Black-combe Cove at dusk");
    expect(applyLexicon("Perch", [{ word: "Perch", ipa: "pˈɜːtʃ" }])).toBe("Perch");
  });

  it("trims silence but keeps 80 ms of air", () => {
    const sr = 24000;
    const x = new Float32Array(sr); // 1 s
    for (let i = 12000; i < 13200; i++) x[i] = 0.5; // 50 ms of sound
    const y = trimSilence(x, sr);
    expect(y.length).toBeGreaterThan(1200);
    expect(y.length).toBeLessThanOrEqual(1200 + 2 * 0.08 * sr + 2);
  });

  it("encodes a valid mono 16-bit WAV and normalised peaks", () => {
    const x = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const b = wavBytes(x, 24000);
    expect(new TextDecoder().decode(b.slice(0, 4))).toBe("RIFF");
    expect(new TextDecoder().decode(b.slice(8, 12))).toBe("WAVE");
    expect(b.length).toBe(44 + x.length * 2);
    const p = peaksOf(new Float32Array([0.1, 0.2, 0.4, 0.8]), 4);
    expect(Math.max(...p)).toBe(1);
  });

  it("flags lines edited since the voices were made", () => {
    const jobs = planLines(sp);
    const track = { lines: jobs.map((j) => ({ ...j })) } as unknown as VoiceTrack;
    expect(staleLines(sp, track)).toEqual([]);
    const edited = structuredClone(sp);
    const panel = edited.scenes.flatMap((s) => s.panels).find((p) => p.dialogue.some((d) => d.kind !== "sfx"))!;
    const i = panel.dialogue.findIndex((d) => d.kind !== "sfx");
    panel.dialogue[i] = { ...panel.dialogue[i], text: "Something new entirely." };
    expect(staleLines(edited, track)).toEqual([`${panel.id}-d${i}`]);
  });
});
