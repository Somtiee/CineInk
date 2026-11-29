import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import * as C from "./contracts";

const FIX = join(__dirname, "../../../../shared/fixtures");
const load = (f: string) => JSON.parse(readFileSync(join(FIX, f), "utf8"));

const cases: [string, z.ZodType][] = [
  ["provenance.example.json", C.ProvenanceSchema],
  ["story-input.json", C.StoryInputSchema],
  ["screenplay.json", C.ScreenplaySchema],
  ["production-bible.json", C.ProductionBibleSchema],
  ["render-request.json", C.RenderRequestSchema],
  ["voice-request.json", C.VoiceRequestSchema],
  ["motion-request.json", C.MotionRequestSchema],
  ["consistency-request.json", C.ConsistencyRequestSchema],
  ["consistency-result.json", C.ConsistencyResultSchema],
  ["evidence-entry.json", C.EvidenceEntrySchema],
  ["capabilities.json", C.CapabilitiesSchema],
  ["voice-track.json", C.VoiceTrackSchema],
  ["render-request-sdxl.json", C.RenderRequestSchema],
  ["character-dna.json", C.CharacterSchema],
  ["art-style.json", C.ArtStyleSchema],
  ["render-job.json", C.RenderJobSchema],
  ["render-plan.json", C.RenderPlanSchema],
];

describe("shared contract fixtures validate in zod", () => {
  it.each(cases)("%s", (file, schema) => {
    const r = schema.safeParse(load(file));
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
  });

  it("rejects out-of-range render requests", () => {
    expect(C.RenderRequestSchema.safeParse({ ...load("render-request.json"), steps: 200 }).success).toBe(false);
    expect(C.RenderRequestSchema.safeParse({ ...load("render-request.json"), width: 4096 }).success).toBe(false);
  });
});
