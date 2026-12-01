/**
 * Capability negotiation for Direct HTTPS connections (no companion). Mirrors
 * services/connect/cineink_connect/features.py; `features.test.ts` checks the same cases and the VRAM
 * figures against services/gpu/models.json.
 */
import type { Feature, WorkerSystem } from "./client";

export const PROVIDER_VRAM_GB: Record<string, number> = { diffusers: 12, openclip: 3, kokoro: 1, llm: 4 };

type Def = { id: string; label: string; capability: string; provider: string | null; summary: string; vramGb?: number };
export const FEATURES: Def[] = [
  { id: "character-dna", label: "Character DNA references", capability: "image", provider: "diffusers", summary: "Render turnaround and expression references for a character with SDXL." },
  { id: "sdxl-illustration", label: "SDXL panel illustration", capability: "image", provider: "diffusers", summary: "Render comic panels from the Art Director's compiled prompts." },
  { id: "ip-adapter", label: "IP-Adapter reference conditioning", capability: "image", provider: "diffusers", summary: "Keep a character on-model by conditioning on their anchor image." },
  { id: "scene-regeneration", label: "Scene regeneration (new takes)", capability: "image", provider: "diffusers", summary: "Re-render a panel or whole scene with a new seed or settings." },
  { id: "openclip-consistency", label: "OpenCLIP consistency inspection", capability: "consistency", provider: "openclip", summary: "Score each panel against the character anchor (a similarity proxy, not proof of identity)." },
  { id: "kokoro-voice", label: "Kokoro-82M narration on the GPU", capability: "voice", provider: "kokoro", summary: "Synthesize narration on the worker (the browser voice engine works without a GPU)." },
  { id: "story-llm", label: "LLM story direction", capability: "story", provider: "llm", summary: "Qwen2.5-1.5B turns a manuscript into a screenplay (the in-browser director works without a GPU)." },
  { id: "motion-mp4", label: "Narrated MP4 export (FFmpeg)", capability: "motion", provider: "ffmpeg", summary: "Encode the motion comic to MP4 on the worker. Needs FFmpeg, not VRAM." },
  { id: "depth-anything-v2", label: "Depth Anything V2 (parallax depth)", capability: "batch", provider: null, vramGb: 2, summary: "Depth maps for parallax. Runs as the batch script services/gpu/scripts/produce_video.py --depth on the worker; not callable from the Studio yet." },
  { id: "wan22-living-panels", label: "Wan2.2 Living Panels (image-to-video)", capability: "batch", provider: null, vramGb: 24, summary: "Wan2.2-TI2V-5B clips at 1280×704. Measured peak 22.3 GB on an RTX 3090 with CPU offload, so 24 GB is the minimum. Batch script only; not callable from the Studio yet." },
];

const REPO_PROVIDER: Record<string, string> = {
  "stabilityai/stable-diffusion-xl-base-1.0": "diffusers",
  "h94/IP-Adapter": "diffusers",
  "laion/CLIP-ViT-H-14-laion2B-s32B-b79K": "openclip",
  "hexgrad/Kokoro-82M": "kokoro",
  "Qwen/Qwen2.5-1.5B-Instruct": "llm",
};

function vramTotalGb(system: WorkerSystem | null): number | null {
  const v = (system?.gpus ?? []).map((g) => g.memoryTotalMb).filter((x): x is number => typeof x === "number" && x > 0);
  return v.length ? Math.round((Math.max(...v) / 1024) * 10) / 10 : null;
}

export function negotiate(providers: Record<string, string>, system: WorkerSystem | null): Feature[] {
  const vram = vramTotalGb(system);
  const cuda = !!system?.cudaAvailable;
  const weights = system?.weights ?? {};
  return FEATURES.map((f) => {
    const need = f.vramGb ?? PROVIDER_VRAM_GB[f.provider ?? ""] ?? 0;
    const warnings: string[] = [];
    let status: Feature["status"];
    let reason: string | null = null;
    let hardwareOk: boolean | null | undefined;
    if (f.capability === "batch") {
      status = "batch_only";
      reason = `Batch script on the worker, not a Studio action yet. Needs ${need} GB VRAM${vram ? `; this GPU has ${vram} GB.` : "."}`;
      hardwareOk = vram === null ? null : vram >= need;
    } else if (f.capability === "motion") {
      const ok = (providers.motion ?? "unavailable") === "ffmpeg";
      status = ok ? "ready" : "unavailable";
      reason = ok ? null : "FFmpeg is not installed on the worker.";
    } else {
      const active = providers[f.capability] ?? "mock";
      if (active === "mock") {
        status = "mock";
        reason = `The worker runs the mock provider here: the pipeline works end to end but no AI model runs. Start the worker with CINEINK_PROVIDERS including ${f.provider}.`;
      } else if (active !== f.provider) {
        status = "not_enabled";
        reason = `Provider ${f.provider} is not enabled on the worker.`;
      } else if (!cuda) {
        status = "no_cuda";
        reason = "The worker's PyTorch cannot see a CUDA GPU (driver or CUDA build mismatch).";
      } else if (vram !== null && vram < need) {
        status = "insufficient_vram";
        reason = `Needs about ${need} GB VRAM; this GPU has ${vram} GB.`;
      } else {
        status = "ready";
        const missing = Object.entries(weights).filter(([repo, ok]) => ok === false && REPO_PROVIDER[repo] === f.provider).map(([repo]) => repo);
        if (missing.length) warnings.push(`Weights not downloaded yet (${missing.join(", ")}): the first job downloads them and will be slow.`);
        if (vram === null) warnings.push("VRAM could not be read from the worker.");
      }
    }
    return { id: f.id, label: f.label, summary: f.summary, capability: f.capability, vramGb: need, status, reason, warnings, hardwareOk, available: status === "ready" || status === "mock" };
  });
}
