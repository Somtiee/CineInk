/** Cinematic Motion Studio — timeline + camera math (pure, testable). */
import type { Camera, DialogueLine, Panel, Scene, Screenplay } from "../contracts";

export interface TimelineClip {
  sceneIndex: number;
  panel: Panel;
  scene: Scene;
  start: number;
  end: number;
  /** Dialogue lines with their own start/end inside the clip. */
  lines: { line: DialogueLine; start: number; end: number }[];
}

export function buildTimeline(sp: Screenplay): { clips: TimelineClip[]; duration: number } {
  const clips: TimelineClip[] = [];
  let t = 0;
  for (const scene of sp.scenes) {
    for (const panel of scene.panels) {
      const n = panel.dialogue.length;
      const slot = n ? panel.durationSec / n : 0;
      clips.push({
        sceneIndex: scene.index,
        scene,
        panel,
        start: t,
        end: t + panel.durationSec,
        lines: panel.dialogue.map((line, i) => ({ line, start: t + i * slot, end: t + (i + 1) * slot })),
      });
      t += panel.durationSec;
    }
  }
  return { clips, duration: t };
}

export function clipAt(clips: TimelineClip[], t: number): TimelineClip | undefined {
  return clips.find((c) => t >= c.start && t < c.end) ?? clips[clips.length - 1];
}

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

/** Camera transform for progress p∈[0,1]: scale + translate as fraction of frame. */
export function cameraTransform(camera: Camera, p: number): { scale: number; x: number; y: number } {
  const e = ease(Math.min(1, Math.max(0, p)));
  switch (camera) {
    case "push-in":
      return { scale: 1.05 + 0.15 * e, x: 0, y: 0 };
    case "pull-out":
      return { scale: 1.2 - 0.15 * e, x: 0, y: 0 };
    case "pan-left":
      return { scale: 1.15, x: 0.06 - 0.12 * e, y: 0 };
    case "pan-right":
      return { scale: 1.15, x: -0.06 + 0.12 * e, y: 0 };
    case "tilt-up":
      return { scale: 1.15, x: 0, y: -0.06 + 0.12 * e };
    case "tilt-down":
      return { scale: 1.15, x: 0, y: 0.06 - 0.12 * e };
    default:
      return { scale: 1.05, x: 0, y: 0 };
  }
}
