/**
 * GPU CONNECT provider: the user's own worker, reached only through the CINEINK Connect companion on
 * 127.0.0.1. Nothing goes through Vercel and nothing can reach the project owner's GPU.
 *
 * - Each capability uses the worker only when negotiation says it is `ready` (or `mock`, which the
 *   worker labels as mock in provenance). Anything else falls back to the in-browser engine, whose
 *   output carries its own honest label (procedural / palette heuristic).
 * - Results are IMPORTED into the project: worker files are fetched with the session token and
 *   stored as data URLs, so they live in the user's IndexedDB project and survive disconnecting.
 * - Project images used as references are uploaded to the worker first (/v1/assets/upload).
 */
import { z } from "zod";
import { EvidenceEntrySchema, type AssetRef } from "../contracts";
import type { Feature } from "../connect/client";

/** What the provider needs from a backend: the companion client or a Direct HTTPS worker. */
export interface WorkerBackend {
  base: string;
  raw(path: string, init?: { method?: string; body?: unknown }): Promise<Response>;
}
import { createDemoProvider } from "./demo";
import { createRemoteProvider } from "./remote";
import type { Availability, StudioProvider } from "./types";

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

const FEATURE_FOR = { image: "sdxl-illustration", consistency: "openclip-consistency", story: "story-llm", voice: "kokoro-voice", motionExport: "motion-mp4" } as const;

export function createConnectProvider(client: WorkerBackend, features: Record<string, Feature>, gpuLabel: string | null): StudioProvider {
  const base = `${client.base}/v1/worker`;
  const authed: typeof fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith(`${base}/`)) throw new Error("GPU Connect only talks to the local companion.");
    const path = url.slice(client.base.length);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    return client.raw(path, { method: init?.method, body }).catch((e) => {
      // Re-shape companion errors as a worker-style JSON response so remote.ts reports them.
      const err = e as { code?: string; detail?: string; status?: number };
      return new Response(JSON.stringify({ error: err.code ?? "error", detail: err.detail ?? String(e) }), { status: err.status || 502, headers: { "content-type": "application/json" } });
    });
  };
  const remote = createRemoteProvider("live", base, authed);
  const demo = createDemoProvider();
  const uploaded = new Map<string, string>(); // data URL -> /assets/name on the worker

  const usesWorker = (id: string) => ["ready", "mock"].includes(features[id]?.status ?? "");
  const avail = (key: keyof typeof FEATURE_FOR, fallback: Availability): Availability & { onGpu?: boolean } => {
    const f = features[FEATURE_FOR[key]];
    if (f?.status === "ready") return { available: true, onGpu: true, reason: `Your GPU · ${gpuLabel ?? "worker"}` };
    if (f?.status === "mock") return { available: true, onGpu: false, reason: "Your worker runs mock providers: results are labelled Mock, no AI." };
    return { ...fallback, onGpu: false, reason: `${f?.reason ?? "Not available on your worker."} Using the in-browser engine instead.` };
  };

  async function importAsset(a: AssetRef): Promise<AssetRef> {
    const m = a.url.match(/\/assets\/([\w.-]+)$/);
    if (!m) return a;
    const r = await client.raw(`/v1/worker/assets/${m[1]}`, {});
    const dataUrl = await blobToDataUrl(await r.blob());
    uploaded.set(dataUrl, `/assets/${m[1]}`);
    return { ...a, url: dataUrl };
  }

  async function toWorkerRef(url: string): Promise<string> {
    if (url.startsWith("/assets/")) return url;
    if (url.startsWith(`${base}/assets/`)) return url.slice(base.length);
    const known = uploaded.get(url);
    if (known) return known;
    let dataUrl = url;
    if (!url.startsWith("data:")) dataUrl = await blobToDataUrl(await (await fetch(url)).blob()); // same-origin project art
    const r = await client.raw("/v1/worker/v1/assets/upload", { body: { dataUrl } });
    const ref = ((await r.json()) as { url: string }).url;
    uploaded.set(url, ref);
    uploaded.set(dataUrl, ref);
    return ref;
  }

  return {
    mode: "live",
    label: `GPU Connect · ${gpuLabel ?? "your worker"}`,
    availability: {
      story: avail("story", demo.availability.story),
      image: avail("image", demo.availability.image),
      consistency: avail("consistency", demo.availability.consistency),
      voice: avail("voice", demo.availability.voice),
      motionExport: avail("motionExport", demo.availability.motionExport),
      evidence: { available: true },
    },
    directStory: (input) => (usesWorker(FEATURE_FOR.story) ? remote.directStory(input) : demo.directStory(input)),
    async renderImage(req, ctx) {
      if (!usesWorker(FEATURE_FOR.image)) return demo.renderImage(req, ctx);
      const ip = req.ipAdapterImageUrl ? await toWorkerRef(req.ipAdapterImageUrl) : null;
      return importAsset(await remote.renderImage({ ...req, ipAdapterImageUrl: ip }, ctx));
    },
    async scoreConsistency(anchorUrl, candidateUrls, palette, boxes) {
      if (!usesWorker(FEATURE_FOR.consistency) || !anchorUrl) return demo.scoreConsistency(anchorUrl, candidateUrls, palette, boxes);
      const [a, ...c] = await Promise.all([anchorUrl, ...candidateUrls].map(toWorkerRef));
      return remote.scoreConsistency(a, c, palette, boxes);
    },
    async synthesizeVoice(req) {
      if (!usesWorker(FEATURE_FOR.voice)) return demo.synthesizeVoice(req);
      return importAsset(await remote.synthesizeVoice(req));
    },
    async renderMotion(req) {
      if (!usesWorker(FEATURE_FOR.motionExport)) return demo.renderMotion(req);
      const clips = await Promise.all(req.clips.map(async (c) => ({ ...c, imageUrl: await toWorkerRef(c.imageUrl), audioUrl: c.audioUrl ? await toWorkerRef(c.audioUrl) : c.audioUrl })));
      return importAsset(await remote.renderMotion({ ...req, clips }));
    },
    evidence: async () => z.array(EvidenceEntrySchema).parse(await (await client.raw("/v1/evidence")).json()),
  };
}
