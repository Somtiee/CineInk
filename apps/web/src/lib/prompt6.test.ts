// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { CapabilitiesSchema, type ContinuityCheck } from "./contracts";
import { buildLastLighthouseScreenplay } from "./demo/lastLighthouse";
import { bandFor, continuityFindings, needsRegeneration, regionFor } from "./engines/regions";
import { ADMIN_PATHS, JOB_PATHS, maxPerMinute, proxyDisabled, SlidingWindow, STATUS_PATHS } from "./liveGuard";
import { reviewLogCSV } from "./reviewLog";
import { useStudio } from "./store";
import { RenderJobSchema } from "./contracts";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const jobFixture = JSON.parse(readFileSync(join(__dirname, "../../../../shared/fixtures/render-job.json"), "utf8"));

const check = (over: Partial<ContinuityCheck>): ContinuityCheck => ({
  score: 0.9,
  method: "openclip",
  region: { x: 0, y: 0, w: 1, h: 1 },
  referenceId: null,
  artUrl: null,
  human: null,
  note: "",
  checkedAt: "2026-11-28T00:00:00Z",
  ...over,
});

describe("consistency regions and findings", () => {
  const sp = buildLastLighthouseScreenplay();
  const panel = sp.scenes.flatMap((s) => s.panels).find((p) => p.characterIds.length >= 1)!;
  const cid = panel.characterIds[0];

  it("estimates a region inside the image and prefers the saved box", () => {
    const r = regionFor(panel, cid);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(1.0001);
    expect(r.y + r.h).toBeLessThanOrEqual(1.0001);
    const saved = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    expect(regionFor({ ...panel, regions: { [cid]: saved } }, cid)).toEqual(saved);
  });

  it("never bands heuristic scores as strong and flags weak OpenCLIP scores", () => {
    expect(bandFor(undefined)).toBe("unscored");
    expect(bandFor(check({ method: "palette-heuristic", score: 0.99 }))).toBe("check");
    expect(bandFor(check({ score: 0.85 }))).toBe("strong");
    expect(bandFor(check({ score: 0.6 }))).toBe("weak");
    expect(needsRegeneration({ ...panel, checks: { [cid]: check({ score: 0.6 }) } }, cid)).toBe(true);
    expect(needsRegeneration({ ...panel, checks: { [cid]: check({ human: "issue" }) } }, cid)).toBe(true);
    expect(needsRegeneration({ ...panel, checks: { [cid]: check({ score: 0.95 }) } }, cid)).toBe(false);
  });

  it("says procedural draft scores are meaningless and detects stale checks", () => {
    const f = continuityFindings(sp, { ...panel, checks: { [cid]: check({ artUrl: "old" }) } }, cid);
    const text = f.map((x) => x.text).join(" | ");
    expect(text).toMatch(/meaningless|anchor/i);
    expect(text).toMatch(/stale/);
  });
});

describe("live proxy guard", () => {
  it("separates job, status and admin paths", () => {
    expect(JOB_PATHS.test("v1/images/render")).toBe(true);
    expect(JOB_PATHS.test("v1/admin/disable")).toBe(false);
    expect(ADMIN_PATHS.test("v1/admin/disable")).toBe(true);
    expect(STATUS_PATHS.test("v1/capabilities")).toBe(true);
    expect(JOB_PATHS.test("v1/images/render/../../x")).toBe(false);
  });

  it("reads the kill switch and limit from env", () => {
    expect(proxyDisabled({ CINEINK_LIVE_DISABLED: "1" })).toBe(true);
    expect(proxyDisabled({})).toBe(false);
    expect(maxPerMinute({ CINEINK_LIVE_MAX_PER_MIN: "5" })).toBe(5);
    expect(maxPerMinute({ CINEINK_LIVE_MAX_PER_MIN: "nope" })).toBe(20);
  });

  it("sliding window refuses over the limit and recovers", () => {
    let t = 0;
    const w = new SlidingWindow(2, 1000, () => t);
    expect([w.take(), w.take(), w.take()]).toEqual([true, true, false]);
    expect(w.retryAfterSec()).toBe(1);
    t = 1001;
    expect(w.take()).toBe(true);
  });

  it("capabilities contract accepts old and new workers", () => {
    const base = { service: "cineink-gpu", version: "0.1.0", gpu: null, providers: {}, budgetUsd: 5, spentUsd: 0 };
    expect(CapabilitiesSchema.parse(base).disabled).toBe(false);
    expect(CapabilitiesSchema.parse({ ...base, disabled: true, disabledReason: "drill", limits: { maxJobsPerHour: 1, maxConcurrent: 1, jobTimeoutS: 5, jobsLastHour: 0 } }).disabled).toBe(true);
  });
});

describe("storyboard and publisher store actions", () => {
  beforeEach(() => useStudio.getState().loadSample());

  it("reorders panels and scenes, reindexing", () => {
    const s0 = useStudio.getState().screenplay;
    const scene = s0.scenes.find((s) => s.panels.length >= 2)!;
    const [a, b] = scene.panels.map((p) => p.id);
    useStudio.getState().reorderPanel(scene.id, 0, 1);
    const after = useStudio.getState().screenplay.scenes.find((s) => s.id === scene.id)!;
    expect(after.panels.slice(0, 2).map((p) => p.id)).toEqual([b, a]);
    expect(after.panels.map((p) => p.index)).toEqual(after.panels.map((_, k) => k));
    useStudio.getState().reorderPanel(scene.id, 0, 99); // out of range: no-op
    expect(useStudio.getState().screenplay.scenes.find((s) => s.id === scene.id)!.panels[0].id).toBe(b);

    if (s0.scenes.length >= 2) {
      const ids = s0.scenes.map((s) => s.id);
      useStudio.getState().reorderScene(0, 1);
      expect(useStudio.getState().screenplay.scenes.slice(0, 2).map((s) => s.id)).toEqual([ids[1], ids[0]]);
    }
  });

  it("merges publication settings and balloon placements", () => {
    useStudio.getState().setPublication({ gutterMm: 5, format: "webtoon" });
    const pub = useStudio.getState().screenplay.publication;
    expect(pub.gutterMm).toBe(5);
    expect(pub.format).toBe("webtoon");
    expect(pub.marginMm).toBe(11);
    const panel = useStudio.getState().screenplay.scenes.flatMap((s) => s.panels).find((p) => p.dialogue.length)!;
    useStudio.getState().setLinePlacement(panel.id, 0, { x: 0.2, y: 0.1, tailX: 0.5, tailY: 0.9 });
    const line = useStudio.getState().screenplay.scenes.flatMap((s) => s.panels).find((p) => p.id === panel.id)!.dialogue[0];
    expect(line.placement?.x).toBe(0.2);
    useStudio.getState().setLinePlacement(panel.id, 0, null);
    expect(useStudio.getState().screenplay.scenes.flatMap((s) => s.panels).find((p) => p.id === panel.id)!.dialogue[0].placement).toBeUndefined();
  });
});

describe("review log export", () => {
  it("exports only decided jobs, with accepted/rejected and quoted notes", () => {
    const base = RenderJobSchema.parse(jobFixture);
    const jobs = [
      { ...base, id: "a", status: "approved" as const },
      { ...base, id: "b", status: "rejected" as const, error: 'hands, "extra" finger' },
      { ...base, id: "c", status: "queued" as const },
    ];
    const lines = reviewLogCSV(jobs).trim().split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(",accepted,");
    expect(lines[2]).toContain(",rejected,");
    expect(lines[2]).toContain('"hands, ""extra"" finger');
    expect(lines.join()).not.toContain("queued");
  });
});
