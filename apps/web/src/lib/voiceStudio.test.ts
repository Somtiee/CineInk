// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { describe, expect, it, beforeEach } from "vitest";
import { VoiceDirectionSchema, VoiceTrackSchema, DialogueLineSchema, ScreenplaySchema } from "./contracts";
import { useStudio } from "./store";
import { KOKORO_VOICES, voiceLabel } from "./voiceTrack";
import { buildLastLighthouseScreenplay } from "./demo/lastLighthouse";
import fixture from "../../../../shared/fixtures/voice-track.json";

describe("Voice Studio contracts", () => {
  it("accepts delivery per line", () => {
    const d = DialogueLineSchema.parse({ characterId: null, text: "The bells are silent.", kind: "caption", delivery: { speed: 0.9, pauseAfterSec: 0.5 } });
    expect(d.delivery?.speed).toBe(0.9);
    expect(() => DialogueLineSchema.parse({ characterId: null, text: "x", kind: "caption", delivery: { speed: 3 } })).toThrow();
  });

  it("gives every screenplay sensible voice defaults", () => {
    const sp = ScreenplaySchema.parse(buildLastLighthouseScreenplay());
    expect(sp.voice.narrator.kokoroVoice).toBe("bm_lewis");
    expect(sp.voice.gapSec).toBeGreaterThan(0);
    expect(sp.voice.ambienceGainDb).toBeLessThan(0);
  });

  it("validates the saved voice-track fixture", () => {
    const t = VoiceTrackSchema.parse(fixture);
    expect(t.synthesis.engine).toContain("kokoro");
    expect(t.lines[0].durationSec).toBeGreaterThan(0);
    expect(t.lines[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(t.master.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(t.tracks[0].kind).toMatch(/^(bed|music|sfx)$/);
  });

  it("labels Kokoro voices from the catalog", () => {
    expect(KOKORO_VOICES.map((v) => v.id)).toContain("bm_lewis");
    expect(voiceLabel("bm_george")).toMatch(/George/);
    expect(voiceLabel(null)).toBe("Narrator");
    expect(voiceLabel("unknown_voice")).toBe("unknown_voice");
  });

  it("voice direction clamps gains", () => {
    expect(() => VoiceDirectionSchema.parse({ ambienceGainDb: 5 })).toThrow();
    expect(() => VoiceDirectionSchema.parse({ musicGainDb: -80 })).toThrow();
  });
});

describe("Voice Studio store actions", () => {
  beforeEach(() => useStudio.getState().loadSample());

  it("edits line text and delivery, assigns voices, and tunes direction", () => {
    const sp = useStudio.getState().screenplay;
    const panel = sp.scenes.flatMap((s) => s.panels).find((p) => p.dialogue.length)!;
    useStudio.getState().setLineText(panel.id, 0, "Lines can be edited for pronunciation.");
    useStudio.getState().setLineDelivery(panel.id, 0, { speed: 0.9, pauseAfterSec: 0.4 });
    const line = useStudio.getState().screenplay.scenes.flatMap((s) => s.panels).find((p) => p.id === panel.id)!.dialogue[0];
    expect(line.text).toMatch(/pronunciation/);
    expect(line.delivery).toEqual({ speed: 0.9, pauseAfterSec: 0.4 });
    useStudio.getState().setLineDelivery(panel.id, 0, { speed: undefined, pauseAfterSec: undefined });
    const cleared = useStudio.getState().screenplay.scenes.flatMap((s) => s.panels).find((p) => p.id === panel.id)!.dialogue[0];
    expect(cleared.delivery).toBeUndefined();

    const c = sp.characters[0];
    useStudio.getState().setCharacterVoice(c.id, { kokoroVoice: "am_michael", speed: 1.1 });
    const updated = useStudio.getState().screenplay.characters.find((x) => x.id === c.id)!;
    expect(updated.voice.kokoroVoice).toBe("am_michael");
    expect(updated.voice.speed).toBeCloseTo(1.1);

    useStudio.getState().setVoiceDirection({ gapSec: 1.0, lexicon: [{ word: "Mira", say: "Meera" }] });
    const dir = useStudio.getState().screenplay.voice;
    expect(dir.gapSec).toBe(1.0);
    expect(dir.lexicon[0].say).toBe("Meera");
  });
});
