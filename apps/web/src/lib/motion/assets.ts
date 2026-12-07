/**
 * Which picture each shot uses per aspect (Prompt 9). Vertical editions prefer the
 * accepted vertical-webtoon renders when they exist; otherwise the panel art, then the
 * procedural draft frame. Nothing is upscaled here: the renderer cover-fits at draw time.
 */
import type { Screenplay, VoiceTrack } from "../contracts";
import { cachedAsset } from "../demo/cachedArt";
import { draftFrameAsset } from "../engines/draftFrame";
import { savedVoiceTrack } from "../voiceTrack";
import { ClipDecoder } from "./clipDecoder";
import { FLAGSHIP_CLIPS, panelClipKey } from "./clips";
import { loadImage, type FrameAssets } from "./draw";
import type { Aspect } from "./timeline";

/** True for the bundled flagship production (its panel ids carry the flagship project id). */
export function isFlagship(sp: Screenplay): boolean {
  return sp.scenes.some((s) => s.panels.some((p) => p.id.startsWith("proj-the-last-lighthouse-")));
}

export function shotImageUrl(sp: Screenplay, panelId: string, aspect: Aspect): { url: string; source: string; width: number | null; height: number | null } {
  for (const scene of sp.scenes) {
    const panel = scene.panels.find((p) => p.id === panelId);
    if (!panel) continue;
    if (aspect === "9:16") {
      const v = cachedAsset(`webtoon:${panel.id}`);
      if (v) return { url: v.url, source: "webtoon render (gpu-cached)", width: v.width ?? null, height: v.height ?? null };
    }
    if (panel.art) return { url: panel.art.url, source: panel.art.provenance.source, width: panel.art.width ?? null, height: panel.art.height ?? null };
    const d = draftFrameAsset(scene, panel, sp.characters);
    return { url: d.url, source: "procedural", width: d.width ?? null, height: d.height ?? null };
  }
  return { url: "", source: "missing", width: null, height: null };
}

export async function loadFrameAssets(sp: Screenplay, aspect: Aspect): Promise<FrameAssets> {
  const ids = sp.scenes.flatMap((s) => s.panels.map((p) => p.id));
  const imgs = await Promise.all(ids.map((id) => loadImage(shotImageUrl(sp, id, aspect).url)));
  const images = new Map<string, HTMLImageElement>();
  ids.forEach((id, i) => imgs[i] && images.set(id, imgs[i]!));
  const arts = sp.scenes.flatMap((s) => s.panels.map((p) => p.art?.url)).filter((u): u is string => Boolean(u));
  const firstArt = arts[0] ?? null;
  const lastArt = arts.at(-1) ?? firstArt;
  // The bundled cover and credits plate belong to the flagship; any other project uses its own art.
  const flagship = isFlagship(sp);
  const [cover, creditsPlate] = await Promise.all([
    loadImage((flagship ? cachedAsset("cover:front")?.url : null) ?? firstArt),
    loadImage((flagship ? cachedAsset("env:env-lighthouse-exterior")?.url : null) ?? lastArt),
  ]);
  return { images, cover, creditsPlate, clips: clipsFor(sp, aspect), clipFrames: new Map() };
}

/** Accepted GPU living-panel clips for this screenplay and aspect (flagship only). */
export function clipsFor(sp: Screenplay, aspect: Aspect): Map<string, ClipDecoder> {
  const out = new Map<string, ClipDecoder>();
  if (!Object.keys(FLAGSHIP_CLIPS).length) return out;
  for (const s of sp.scenes)
    for (const p of s.panels) {
      const key = panelClipKey(p.id);
      if (key && FLAGSHIP_CLIPS[key]) out.set(p.id, new ClipDecoder(FLAGSHIP_CLIPS[key]));
    }
  if (!out.size && !panelClipKey(sp.scenes[0]?.panels[0]?.id ?? "")) return out;
  const opening = FLAGSHIP_CLIPS[aspect === "9:16" ? "opening-9:16" : "opening-16:9"] ?? FLAGSHIP_CLIPS["opening-16:9"];
  if (opening) out.set("opening", new ClipDecoder(opening));
  if (FLAGSHIP_CLIPS.credits) out.set("credits", new ClipDecoder(FLAGSHIP_CLIPS.credits));
  return out;
}

/** The saved voice track applies only to the screenplay it was synthesised for. */
export function voiceTrackFor(sp: Screenplay): VoiceTrack | null {
  const t = savedVoiceTrack();
  if (!t) return null;
  const panelIds = new Set(sp.scenes.flatMap((s) => s.panels.map((p) => p.id)));
  return t.lines.some((l) => l.panelId && panelIds.has(l.panelId)) ? t : null;
}
