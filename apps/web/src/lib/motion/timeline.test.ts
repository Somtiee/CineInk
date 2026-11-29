import { describe, expect, it } from "vitest";
import { buildLastLighthouseScreenplay } from "../demo/lastLighthouse";
import { withCachedArt } from "../demo/cachedArt";
import { savedVoiceTrack } from "../voiceTrack";
import { autoDurations, buildMotionTimeline, cameraAt, cueAt, moveFor, shotAt, toSRT, type Move } from "./timeline";

const track = savedVoiceTrack();
const base = withCachedArt(buildLastLighthouseScreenplay());

describe("motion timeline (flagship + measured voice track)", () => {
  const tl = buildMotionTimeline(base, track);

  it("uses the genuine cached GPU art for every flagship panel (regression: null fields used to fail validation)", () => {
    const panels = base.scenes.flatMap((s) => s.panels);
    expect(panels.filter((p) => p.art?.provenance.source === "gpu-cached").length).toBe(panels.length);
  });

  it("uses the real voice track", () => {
    expect(track).not.toBeNull();
    expect(tl.subtitles.length).toBe(track!.lines.length);
  });

  it("never cuts speech: every shot is at least as long as its speech", () => {
    for (const s of tl.shots) expect(s.end - s.start).toBeGreaterThanOrEqual(s.minDuration - 1e-6);
    for (const c of tl.subtitles) {
      const host = tl.shots.find((s) => c.start >= s.start - 1e-6 && c.end <= s.end + 1e-6);
      expect(host, `cue ${c.id} sits inside one shot`).toBeTruthy();
    }
  });

  it("cue durations equal the measured WAV durations and never overlap", () => {
    for (const c of tl.subtitles) {
      const l = track!.lines.find((x) => x.id === c.id)!;
      expect(c.end - c.start).toBeCloseTo(l.durationSec, 2);
    }
    for (let i = 1; i < tl.subtitles.length; i++) expect(tl.subtitles[i].start).toBeGreaterThanOrEqual(tl.subtitles[i - 1].end);
  });

  it("is contiguous: opening → shots → credits, with intentional transitions", () => {
    expect(tl.shots[0].start).toBe(tl.opening.end);
    for (let i = 1; i < tl.shots.length; i++) expect(tl.shots[i].start).toBeCloseTo(tl.shots[i - 1].end, 3);
    expect(tl.credits.start).toBeCloseTo(tl.shots.at(-1)!.end, 3);
    expect(tl.shots[0].transitionIn).toBe("fade-in");
    for (const s of tl.shots.slice(1)) expect(s.transitionIn).toBe(s.panelIndex === 0 ? "crossfade" : "cut");
  });

  it("audio: every line clip matches its cue; beds span the program with fades", () => {
    const lines = tl.audio.filter((a) => a.kind === "narration" || a.kind === "dialogue");
    expect(lines.length).toBe(tl.subtitles.length);
    lines.forEach((a) => expect(tl.subtitles.some((c) => Math.abs(c.start - a.start) < 1e-6)).toBe(true));
    const beds = tl.audio.filter((a) => a.kind === "bed" || a.kind === "music");
    expect(beds.length).toBe(2);
    for (const b of beds) {
      expect(b.duration).toBeCloseTo(tl.duration, 3);
      expect(b.fadeIn).toBeGreaterThan(0);
      expect(b.fadeOut).toBeGreaterThan(0);
    }
  });

  it("camera grammar is gentle and not repetitive", () => {
    const moves: Move[] = ["push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "hold"];
    for (const m of moves)
      for (const p of [0, 0.5, 1]) {
        const c = cameraAt(m, p);
        expect(c.scale).toBeGreaterThanOrEqual(1);
        expect(c.scale).toBeLessThanOrEqual(1.08 + 1e-9);
        expect(Math.abs(c.x)).toBeLessThanOrEqual(0.03 + 1e-9);
        expect(Math.abs(c.y)).toBeLessThanOrEqual(0.03 + 1e-9);
      }
    for (let i = 1; i < tl.shots.length; i++) if (tl.shots[i].move !== "hold") expect(tl.shots[i].move).not.toBe(tl.shots[i - 1].move);
    expect(moveFor({ ...base.scenes[0].panels[0], camera: "pan-left" }, null)).toBe("pan-left");
  });

  it("lookups and SRT", () => {
    const c = tl.subtitles[0];
    expect(cueAt(tl, c.start + 0.01)?.id).toBe(c.id);
    expect(shotAt(tl, tl.opening.end + 0.01)?.index).toBe(0);
    expect(shotAt(tl, 0.1)).toBeNull();
    const srt = toSRT(tl);
    expect(srt).toMatch(/^1\n\d\d:\d\d:\d\d,\d\d\d --> \d\d:\d\d:\d\d,\d\d\d\n/);
    expect(srt.trim().split(/\n\n/).length).toBe(tl.subtitles.length);
  });

  it("auto-timing fits narration and keeps silent panels short", () => {
    const d = autoDurations(base, track);
    const auto = { ...base, scenes: base.scenes.map((s) => ({ ...s, panels: s.panels.map((p) => ({ ...p, durationSec: d[p.id] })) })) };
    const t2 = buildMotionTimeline(auto, track);
    for (const s of t2.shots) expect(s.end - s.start).toBeCloseTo(Math.max(d[s.panelId], s.minDuration), 3);
    console.log(
      `flagship pacing — panel durations: ${tl.duration.toFixed(1)} s; auto-timed: ${t2.duration.toFixed(1)} s; speech ${t2.speechSec.toFixed(1)} s; shots ${t2.shots.length}`,
    );
  });

  it("a project without a voice track is silent but valid", () => {
    const t3 = buildMotionTimeline(base, null);
    expect(t3.subtitles.length).toBe(0);
    expect(t3.audio.length).toBe(0);
    expect(t3.notes.join(" ")).toMatch(/silent/);
  });
});
