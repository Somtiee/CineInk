import { describe, expect, it } from "vitest";
import { FLAGSHIP_CLIPS, clipTime, panelClipKey } from "./clips";

describe("living-panel clips", () => {
  it("maps shot time into clip time: natural speed, slows to 0.6×, then ping-pongs", () => {
    const clip = 97 / 24; // 4.04 s
    const end = clip - 1 / 24;
    // Shot shorter than the clip: natural speed.
    expect(clipTime(1, 3, clip)).toBeCloseTo(1, 5);
    // Shot a bit longer: slowed so the clip spans the shot.
    expect(clipTime(5, 5, clip)).toBeCloseTo(end, 3);
    // Much longer shot: rate floors at 0.6×, then ping-pongs within [0, end].
    for (let t = 0; t < 12; t += 0.37) {
      const ct = clipTime(t, 12, clip);
      expect(ct).toBeGreaterThanOrEqual(0);
      expect(ct).toBeLessThanOrEqual(end + 1e-9);
    }
    expect(clipTime(end / 0.6 + 1, 12, clip)).toBeLessThan(end);
    // Continuity: no jumps larger than one 30 fps step at 1× rate.
    let prev = clipTime(0, 12, clip);
    for (let f = 1; f < 360; f++) {
      const ct = clipTime(f / 30, 12, clip);
      expect(Math.abs(ct - prev)).toBeLessThanOrEqual(1 / 30 + 1e-9);
      prev = ct;
    }
    expect(clipTime(2, 4, 0)).toBe(0);
  });

  it("keys clips only for flagship panels", () => {
    expect(panelClipKey("proj-the-last-lighthouse-2hve-s1-p1")).toBe("s1-p1");
    expect(panelClipKey("proj-other-story-s1-p1")).toBeNull();
  });

  it("ships a valid clip manifest", () => {
    for (const c of Object.values(FLAGSHIP_CLIPS)) {
      expect(c.url).toMatch(/^\/media\/flagship\/clips\/.+\.(webm|mp4)$/);
      expect(c.gpuSeconds).toBeGreaterThan(0);
      expect(c.model).toMatch(/Wan2\.2/);
    }
  });
});
