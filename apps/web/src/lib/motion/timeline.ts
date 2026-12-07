/**
 * Motion timeline (Prompt 9). Pure and deterministic: the Motion Studio preview and the
 * local MP4 render worker both build exactly this structure, so what you see is what is
 * exported.
 *
 * A CINEINK motion comic is illustrated stills with intentional camera moves, cuts,
 * crossfades, narration, dialogue, ambience and subtitles. It is NOT continuous
 * character animation, and the credits say so.
 *
 * Timing rule: a shot is never shorter than the speech placed in it. Speech durations
 * come from the measured Kokoro WAVs (VoiceTrack), not from estimates.
 */
import type { Camera, Panel, Scene, Screenplay, Shot as ShotType, VoiceTrack } from "../contracts";
import { FLAGSHIP_CLIPS, panelClipKey } from "./clips";

export type Aspect = "16:9" | "1:1" | "9:16";
export const ASPECTS: Record<Aspect, { w: number; h: number; label: string; slug: string }> = {
  "16:9": { w: 1920, h: 1080, label: "Widescreen · 1920×1080", slug: "1080p" },
  "1:1": { w: 1080, h: 1080, label: "Square · 1080×1080", slug: "square" },
  "9:16": { w: 1080, h: 1920, label: "Vertical · 1080×1920", slug: "vertical" },
};
export const FPS = 30;

/** Camera grammar: gentle, eased, one move per shot. Max 8 % zoom, 3 % pan. */
export type Move = "push-in" | "pull-out" | "pan-left" | "pan-right" | "tilt-up" | "tilt-down" | "hold";
export const MOVE_LABEL: Record<Move, string> = {
  "push-in": "Slow push-in",
  "pull-out": "Slow pull-out",
  "pan-left": "Pan left",
  "pan-right": "Pan right",
  "tilt-up": "Tilt up",
  "tilt-down": "Tilt down",
  hold: "Locked-off hold",
};

/** Intentional defaults: the panel's own camera if set, else chosen by shot size. */
export function moveFor(panel: Panel, prev: Move | null): Move {
  const fromCamera: Partial<Record<Camera, Move>> = {
    "push-in": "push-in",
    "pull-out": "pull-out",
    "pan-left": "pan-left",
    "pan-right": "pan-right",
    "tilt-up": "tilt-up",
    "tilt-down": "tilt-down",
  };
  const explicit = fromCamera[panel.camera];
  if (explicit) return explicit;
  const byShot: Record<ShotType, Move> = {
    establishing: "push-in",
    wide: "pan-right",
    "high-angle": "tilt-down",
    "low-angle": "tilt-up",
    medium: "push-in",
    "over-shoulder": "hold",
    close: "hold",
    "extreme-close": "hold",
  };
  const m = byShot[panel.shot];
  // Avoid repeating the same move on consecutive shots (repetition reads as a gimmick).
  if (m === prev && m !== "hold") return m === "push-in" ? "hold" : "push-in";
  return m;
}

export type Transition = "fade-in" | "crossfade" | "cut";

export interface MotionShot {
  id: string;
  panelId: string;
  sceneId: string;
  sceneIndex: number;
  panelIndex: number;
  shot: ShotType;
  start: number;
  end: number;
  move: Move;
  transitionIn: Transition;
  transitionSec: number;
  /** Seconds of speech + lead/tail; the minimum a trim may shorten the shot to. */
  minDuration: number;
  lineIds: string[];
  framing: { x: number; y: number; zoom: number };
}

export interface AudioClip {
  id: string;
  kind: "narration" | "dialogue" | "bed" | "music" | "sfx";
  label: string;
  url: string;
  start: number;
  duration: number;
  gainDb: number;
  fadeIn: number;
  fadeOut: number;
  speaker?: string;
}

export interface SubtitleCue {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker: string;
  kind: "narration" | "speech" | "thought";
}

export interface MotionTimeline {
  fps: number;
  duration: number;
  opening: { start: number; end: number; title: string; subtitle: string };
  credits: { start: number; end: number; lines: { role: string; name: string }[] };
  shots: MotionShot[];
  scenes: { id: string; index: number; title: string; start: number; end: number }[];
  audio: AudioClip[];
  subtitles: SubtitleCue[];
  speechSec: number;
  notes: string[];
}

export interface TimelineOptions {
  openingSec?: number;
  creditsSec?: number;
  leadSec?: number;
  tailSec?: number;
  sceneCrossfadeSec?: number;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Seconds of speech in a panel, from measured audio (incl. gaps and per-line pauses). */
export function speechFor(panel: Panel, track: VoiceTrack | null, gapSec: number): { lines: VoiceTrack["lines"]; seconds: number } {
  const lines = (track?.lines ?? []).filter((l) => l.panelId === panel.id).sort((a, b) => (a.lineIndex ?? 0) - (b.lineIndex ?? 0));
  let seconds = 0;
  lines.forEach((l, i) => {
    seconds += l.durationSec + (i < lines.length - 1 ? gapSec : 0) + (panel.dialogue[l.lineIndex ?? -1]?.delivery?.pauseAfterSec ?? 0);
  });
  return { lines, seconds };
}

/** Durations that fit the narration with breathing room (used by "Auto-time to voice"). */
export function autoDurations(sp: Screenplay, track: VoiceTrack | null, opts: TimelineOptions = {}): Record<string, number> {
  const lead = opts.leadSec ?? 0.6;
  const tail = opts.tailSec ?? 1.0;
  const out: Record<string, number> = {};
  for (const s of sp.scenes)
    for (const p of s.panels) {
      const { seconds } = speechFor(p, track, sp.voice?.gapSec ?? 0.55);
      const silentHold = p.shot === "establishing" || p.shot === "wide" ? 4.2 : 3.2;
      out[p.id] = r3(seconds ? lead + seconds + tail : silentHold);
    }
  return out;
}

export function buildMotionTimeline(sp: Screenplay, track: VoiceTrack | null, opts: TimelineOptions = {}): MotionTimeline {
  const openingSec = opts.openingSec ?? 5;
  const creditsSec = opts.creditsSec ?? 7;
  const lead = opts.leadSec ?? 0.6;
  const tail = opts.tailSec ?? 1.0;
  const xfade = opts.sceneCrossfadeSec ?? 0.9;
  const gap = sp.voice?.gapSec ?? 0.55;
  const notes: string[] = [];

  const shots: MotionShot[] = [];
  const audio: AudioClip[] = [];
  const subtitles: SubtitleCue[] = [];
  const scenes: MotionTimeline["scenes"] = [];
  let t = openingSec;
  let prevMove: Move | null = null;
  let speechSec = 0;

  sp.scenes.forEach((scene: Scene, si) => {
    const sceneStart = t;
    scene.panels.forEach((panel, pi) => {
      const { lines, seconds } = speechFor(panel, track, gap);
      const need = seconds ? lead + seconds + tail : 2.4;
      const requested = Math.max(1.5, panel.durationSec);
      const duration = Math.max(requested, need);
      if (requested < need - 0.01) notes.push(`${scene.title} · panel ${pi + 1}: held ${duration.toFixed(1)} s so its ${seconds.toFixed(1)} s of speech is not cut.`);
      const move = moveFor(panel, prevMove);
      prevMove = move;
      const first = si === 0 && pi === 0;
      const transitionIn: Transition = first ? "fade-in" : pi === 0 ? "crossfade" : "cut";
      const shot: MotionShot = {
        id: `shot-${panel.id}`,
        panelId: panel.id,
        sceneId: scene.id,
        sceneIndex: si,
        panelIndex: pi,
        shot: panel.shot,
        start: r3(t),
        end: r3(t + duration),
        move,
        transitionIn,
        transitionSec: transitionIn === "cut" ? 0 : transitionIn === "fade-in" ? 1.2 : xfade,
        minDuration: r3(need),
        lineIds: lines.map((l) => l.id),
        framing: panel.framing ?? { x: 0.5, y: 0.5, zoom: 1 },
      };
      shots.push(shot);
      // Speech placement: lead-in, then each measured line, gaps and per-line pauses.
      let c = t + lead;
      lines.forEach((l, i) => {
        const kind = l.kind === "narration" || l.kind === "caption" ? "narration" : "dialogue";
        audio.push({ id: `line-${l.id}`, kind, label: `${l.speaker}: ${l.text}`, url: l.url, start: r3(c), duration: l.durationSec, gainDb: 0, fadeIn: 0, fadeOut: 0, speaker: l.speaker });
        subtitles.push({
          id: l.id,
          start: r3(c),
          end: r3(c + l.durationSec),
          text: l.text,
          speaker: l.speaker,
          kind: kind === "narration" ? "narration" : l.kind === "thought" ? "thought" : "speech",
        });
        speechSec += l.durationSec;
        c += l.durationSec + (i < lines.length - 1 ? gap : 0) + (panel.dialogue[l.lineIndex ?? -1]?.delivery?.pauseAfterSec ?? 0);
      });
      t += duration;
    });
    scenes.push({ id: scene.id, index: si, title: scene.title, start: r3(sceneStart), end: r3(t) });
  });

  const creditsStart = t;
  const duration = r3(t + creditsSec);
  for (const tr of track?.tracks ?? []) {
    audio.push({
      id: `track-${tr.id}`,
      kind: tr.kind,
      label: tr.label,
      url: tr.url,
      start: 0,
      duration,
      gainDb: tr.kind === "bed" ? (sp.voice?.ambienceGainDb ?? tr.gainDb) : tr.kind === "music" ? (sp.voice?.musicGainDb ?? tr.gainDb) : tr.gainDb,
      fadeIn: 2.5,
      fadeOut: 3.5,
    });
  }
  if (!track) notes.push("No saved voice track: shots use their panel durations and the film is silent.");

  return {
    fps: FPS,
    duration,
    opening: { start: 0, end: openingSec, title: sp.title, subtitle: "A Cineink motion comic" },
    credits: {
      start: r3(creditsStart),
      end: duration,
      lines: creditsFor(sp, track),
    },
    shots,
    scenes,
    audio,
    subtitles,
    speechSec: r3(speechSec),
    notes,
  };
}

/** Credit for the panel art, from each panel's provenance: never claims more (or less) than what was used. */
export function illustrationCredit(arts: { source: string; provider: string; model?: string | null; gpu?: string | null }[], totalPanels: number): string {
  const parts: string[] = [];
  const live = arts.filter((a) => a.source === "gpu-live");
  if (live.length) {
    const gpus = [...new Set(live.map((a) => a.gpu).filter(Boolean))].join(" / ") || "your GPU";
    const ip = live.some((a) => /IP-Adapter/i.test(a.model ?? ""));
    parts.push(`SDXL${ip ? " + IP-Adapter" : ""} on ${gpus} via GPU Connect · human-reviewed`);
  }
  if (arts.some((a) => a.source === "gpu-cached")) parts.push("SDXL + IP-Adapter on a Vast.ai RTX 3090 · pre-rendered, human-reviewed");
  if (arts.some((a) => a.provider === "user-upload")) parts.push("Artwork uploaded by the creator");
  if (arts.some((a) => a.source === "mock")) parts.push("Mock provider (not AI)");
  const procedural = totalPanels - arts.filter((a) => a.source !== "procedural").length;
  if (procedural > 0) parts.push("Procedural draft frames (not AI)");
  return parts.join(" · ") || "Procedural draft frames (not AI)";
}

function creditsFor(sp: Screenplay, track: VoiceTrack | null): { role: string; name: string }[] {
  const cast = sp.characters.map((c) => c.name).join(" · ");
  const arts = sp.scenes.flatMap((s) => s.panels.map((p) => p.art?.provenance)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const illustration = illustrationCredit(arts, sp.scenes.reduce((n, s) => n + s.panels.length, 0));
  const clipModel = Object.values(FLAGSHIP_CLIPS)[0]?.model;
  const hasClips = Boolean(clipModel) && sp.scenes.some((s) => s.panels.some((p) => panelClipKey(p.id) && FLAGSHIP_CLIPS[panelClipKey(p.id)!]));
  return [
    { role: "An original story", name: sp.title },
    { role: "Characters", name: cast },
    { role: "Illustration", name: illustration },
    { role: "Voices", name: track ? `${track.synthesis.model} on ${track.synthesis.device.toUpperCase()} · synthetic voices` : "None" },
    { role: "Ambience & music", name: track ? "Original, code-synthesised" : "None" },
    ...(hasClips ? [{ role: "Living panels", name: `${clipModel!.split("/").pop()} image-to-video on the rented GPU · pre-rendered, human-reviewed` }] : []),
    {
      role: "Format",
      name: hasClips
        ? "Motion comic: illustrated stills with camera moves; some backgrounds gently animated. Not character animation"
        : "Motion comic: illustrated stills with camera moves, not character animation",
    },
    { role: "Made with", name: "Cineink" },
  ];
}

/** Shot active at time t (or null during the opening/credits). */
export function shotAt(tl: MotionTimeline, t: number): { shot: MotionShot; index: number } | null {
  for (let i = 0; i < tl.shots.length; i++) {
    const s = tl.shots[i];
    if (t >= s.start && t < s.end) return { shot: s, index: i };
  }
  return null;
}

/** Cue showing at time t. */
export function cueAt(tl: MotionTimeline, t: number): SubtitleCue | null {
  return tl.subtitles.find((c) => t >= c.start && t < c.end) ?? null;
}

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Camera transform at progress p ∈ [0,1]: scale ≥ 1 and offset as a fraction of the frame. */
export function cameraAt(move: Move, p: number): { scale: number; x: number; y: number } {
  const e = easeInOut(Math.min(1, Math.max(0, p)));
  switch (move) {
    case "push-in":
      return { scale: 1.0 + 0.08 * e, x: 0, y: 0 };
    case "pull-out":
      return { scale: 1.08 - 0.08 * e, x: 0, y: 0 };
    case "pan-left":
      return { scale: 1.08, x: 0.03 - 0.06 * e, y: 0 };
    case "pan-right":
      return { scale: 1.08, x: -0.03 + 0.06 * e, y: 0 };
    case "tilt-up":
      return { scale: 1.08, x: 0, y: -0.03 + 0.06 * e };
    case "tilt-down":
      return { scale: 1.08, x: 0, y: 0.03 - 0.06 * e };
    default:
      return { scale: 1.03, x: 0, y: 0 };
  }
}

function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const f = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(f).padStart(3, "0")}`;
}

/** SRT from the motion timeline (narration italic; dialogue prefixed by the speaker). */
export function toSRT(tl: MotionTimeline): string {
  return (
    tl.subtitles
      .map((c, i) => {
        const text = c.kind === "narration" ? `<i>${c.text}</i>` : `${c.speaker}: ${c.text}`;
        return `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${text}\n`;
      })
      .join("\n") + "\n"
  );
}
