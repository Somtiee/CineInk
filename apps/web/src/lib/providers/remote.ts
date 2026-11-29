/**
 * Remote provider for LOCAL (direct to FastAPI on localhost) and LIVE
 * (via the Next.js /api/live proxy, which holds the worker token server-side).
 */
import {
  AssetRefSchema,
  ConsistencyResultSchema,
  EvidenceEntrySchema,
  ScreenplaySchema,
  type Mode,
  type Screenplay,
  type StoryInput,
} from "../contracts";
import { checkContent } from "../safety";
import { z } from "zod";
import { SafetyError, type StudioProvider } from "./types";

export function createRemoteProvider(mode: Exclude<Mode, "demo">, baseUrl: string, fetchImpl: typeof fetch = fetch): StudioProvider {
  async function call<T>(path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
    const r = await fetchImpl(`${baseUrl}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(`${r.status} ${j.error ?? r.statusText}${j.detail ? `: ${j.detail}` : ""}`);
    }
    return schema.parse(await r.json());
  }
  const guard = (text: string) => {
    const s = checkContent(text);
    if (!s.ok) throw new SafetyError(s.reasons);
  };
  const ok = { available: true };
  // Worker returns "/assets/x"; the browser reaches it through baseUrl.
  const abs = <A extends { url: string }>(a: A): A => (a.url.startsWith("/assets/") ? { ...a, url: `${baseUrl}${a.url}` } : a);
  const rel = (u: string) => (u.startsWith(`${baseUrl}/assets/`) ? u.slice(baseUrl.length) : u);
  return {
    mode,
    label: mode === "live" ? "Live · Vast.ai GPU" : "Local · FastAPI",
    availability: { story: ok, image: ok, consistency: ok, voice: ok, motionExport: ok, evidence: ok },
    async directStory(input: StoryInput): Promise<Screenplay> {
      guard(`${input.title}\n${input.text}`);
      // No silent fallback: on failure the UI surfaces the error and offers the
      // in-browser director explicitly (so the user knows which engine ran).
      return call("/v1/story/direct", ScreenplaySchema, input);
    },
    async renderImage(req) {
      guard(req.prompt);
      // Worker only accepts its own /assets/... URLs as IP-Adapter references (SSRF guard).
      if (req.ipAdapterImageUrl?.startsWith("data:")) {
        throw new Error("This reference image is a local fixture; render a real reference on the GPU before using it as an IP-Adapter anchor.");
      }
      return abs(await call("/v1/images/render", AssetRefSchema, { ...req, ipAdapterImageUrl: req.ipAdapterImageUrl && rel(req.ipAdapterImageUrl) }));
    },
    scoreConsistency(anchorUrl, candidateUrls, _palette, boxes) {
      return call("/v1/consistency/score", ConsistencyResultSchema, {
        anchorUrl: rel(anchorUrl),
        candidateUrls: candidateUrls.map(rel),
        anchorBox: boxes?.anchorBox ?? null,
        candidateBoxes: boxes?.candidateBoxes,
      });
    },
    async synthesizeVoice(req) {
      guard(req.text);
      return abs(await call("/v1/voice/synthesize", AssetRefSchema, req));
    },
    async renderMotion(req) {
      const clips = req.clips.map((c) => ({ ...c, imageUrl: rel(c.imageUrl), audioUrl: c.audioUrl && rel(c.audioUrl) }));
      return abs(await call("/v1/motion/render", AssetRefSchema, { ...req, clips }));
    },
    evidence() {
      return call("/v1/evidence", z.array(EvidenceEntrySchema));
    },
  };
}
