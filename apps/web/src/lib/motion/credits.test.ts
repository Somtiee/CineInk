import { describe, expect, it } from "vitest";
import { illustrationCredit } from "./timeline";

describe("illustration credit follows real provenance", () => {
  const live = { source: "gpu-live", provider: "diffusers", model: "stabilityai/stable-diffusion-xl-base-1.0@4621659 + h94/IP-Adapter@018e402", gpu: "NVIDIA GeForce RTX 3090" };
  it("credits live GPU Connect renders with the real GPU, not 'procedural'", () => {
    const c = illustrationCredit([live, live, live], 3);
    expect(c).toBe("SDXL + IP-Adapter on NVIDIA GeForce RTX 3090 via GPU Connect · human-reviewed");
    expect(c).not.toMatch(/procedural/i);
  });
  it("keeps the flagship's cached credit and flags anything still procedural", () => {
    expect(illustrationCredit([{ source: "gpu-cached", provider: "diffusers" }], 2)).toBe("SDXL + IP-Adapter on a Vast.ai RTX 3090 · pre-rendered, human-reviewed · Procedural draft frames (not AI)");
    expect(illustrationCredit([], 4)).toBe("Procedural draft frames (not AI)");
    expect(illustrationCredit([{ source: "browser", provider: "user-upload" }], 1)).toBe("Artwork uploaded by the creator");
  });
});
