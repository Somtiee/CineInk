"""Capability negotiation: which Studio features a connected worker can really run.

Inputs are the worker's own answers (`/v1/capabilities` providers and `/v1/system` GPUs/weights),
never assumptions. VRAM figures come from services/gpu/models.json (`vramGb`, summed per provider;
tests keep these in sync) and, for Wan2.2, from the measured peak in the production evidence log.
"""
from __future__ import annotations

from typing import Optional

# provider key -> estimated VRAM (GB) of every model it loads (models.json)
PROVIDER_VRAM_GB = {"diffusers": 12.0, "openclip": 3.0, "kokoro": 1.0, "llm": 4.0}

FEATURES: list[dict] = [
    {"id": "character-dna", "label": "Character DNA references", "capability": "image", "provider": "diffusers",
     "summary": "Render turnaround and expression references for a character with SDXL."},
    {"id": "sdxl-illustration", "label": "SDXL panel illustration", "capability": "image", "provider": "diffusers",
     "summary": "Render comic panels from the Art Director's compiled prompts."},
    {"id": "ip-adapter", "label": "IP-Adapter reference conditioning", "capability": "image", "provider": "diffusers",
     "summary": "Keep a character on-model by conditioning on their anchor image."},
    {"id": "scene-regeneration", "label": "Scene regeneration (new takes)", "capability": "image", "provider": "diffusers",
     "summary": "Re-render a panel or whole scene with a new seed or settings."},
    {"id": "openclip-consistency", "label": "OpenCLIP consistency inspection", "capability": "consistency", "provider": "openclip",
     "summary": "Score each panel against the character anchor (a similarity proxy, not proof of identity)."},
    {"id": "kokoro-voice", "label": "Kokoro-82M narration on the GPU", "capability": "voice", "provider": "kokoro",
     "summary": "Synthesize narration on the worker (the browser voice engine works without a GPU)."},
    {"id": "story-llm", "label": "LLM story direction", "capability": "story", "provider": "llm",
     "summary": "Qwen2.5-1.5B turns a manuscript into a screenplay (the in-browser director works without a GPU)."},
    {"id": "motion-mp4", "label": "Narrated MP4 export (FFmpeg)", "capability": "motion", "provider": "ffmpeg",
     "summary": "Encode the motion comic to MP4 on the worker. Needs FFmpeg, not VRAM."},
    {"id": "depth-anything-v2", "label": "Depth Anything V2 (parallax depth)", "capability": "batch", "provider": None, "vramGb": 2.0,
     "summary": "Depth maps for parallax. Runs as the batch script services/gpu/scripts/produce_video.py --depth on the worker; not callable from the Studio yet."},
    {"id": "wan22-living-panels", "label": "Wan2.2 Living Panels (image-to-video)", "capability": "batch", "provider": None, "vramGb": 24.0,
     "summary": "Wan2.2-TI2V-5B clips at 1280×704. Measured peak 22.3 GB on an RTX 3090 with CPU offload, so 24 GB is the minimum. Batch script only; not callable from the Studio yet."},
]


def _vram_total_gb(system: Optional[dict]) -> Optional[float]:
    gpus = (system or {}).get("gpus") or []
    vals = [g.get("memoryTotalMb") for g in gpus if g.get("memoryTotalMb")]
    return round(max(vals) / 1024, 1) if vals else None


def negotiate(providers: dict[str, str], system: Optional[dict]) -> list[dict]:
    """Return one entry per feature: status ready | mock | not_enabled | no_cuda | insufficient_vram | batch_only | unavailable."""
    vram = _vram_total_gb(system)
    cuda = bool((system or {}).get("cudaAvailable"))
    weights = (system or {}).get("weights") or {}
    out = []
    for f in FEATURES:
        need = f.get("vramGb", PROVIDER_VRAM_GB.get(f["provider"] or "", 0.0))
        entry = {"id": f["id"], "label": f["label"], "summary": f["summary"], "capability": f["capability"], "vramGb": need, "warnings": []}
        if f["capability"] == "batch":
            entry["status"] = "batch_only"
            entry["reason"] = f"Batch script on the worker, not a Studio action yet. Needs {need:g} GB VRAM" + (f"; this GPU has {vram:g} GB." if vram else ".")
            entry["hardwareOk"] = None if vram is None else vram >= need
        elif f["capability"] == "motion":
            active = providers.get("motion", "unavailable")
            entry["status"] = "ready" if active == "ffmpeg" else "unavailable"
            entry["reason"] = None if active == "ffmpeg" else "FFmpeg is not installed on the worker."
        else:
            active = providers.get(f["capability"], "mock")
            if active == "mock":
                entry["status"] = "mock"
                entry["reason"] = "The worker runs the mock provider here: the pipeline works end to end but no AI model runs. Start the worker with CINEINK_PROVIDERS including " + str(f["provider"]) + "."
            elif active != f["provider"]:
                entry["status"] = "not_enabled"
                entry["reason"] = f"Provider {f['provider']} is not enabled on the worker."
            elif not cuda:
                entry["status"] = "no_cuda"
                entry["reason"] = "The worker's PyTorch cannot see a CUDA GPU (driver or CUDA build mismatch)."
            elif vram is not None and vram < need:
                entry["status"] = "insufficient_vram"
                entry["reason"] = f"Needs about {need:g} GB VRAM; this GPU has {vram:g} GB."
            else:
                entry["status"] = "ready"
                entry["reason"] = None
                missing = [repo for repo, ok in weights.items() if ok is False and _repo_provider(repo) == f["provider"]]
                if missing:
                    entry["warnings"].append("Weights not downloaded yet (" + ", ".join(missing) + "): the first job downloads them and will be slow.")
                if vram is None:
                    entry["warnings"].append("VRAM could not be read from the worker.")
        entry["available"] = entry["status"] in ("ready", "mock")
        out.append(entry)
    return out


_REPO_PROVIDER = {
    "stabilityai/stable-diffusion-xl-base-1.0": "diffusers", "h94/IP-Adapter": "diffusers",
    "laion/CLIP-ViT-H-14-laion2B-s32B-b79K": "openclip", "hexgrad/Kokoro-82M": "kokoro", "Qwen/Qwen2.5-1.5B-Instruct": "llm",
}


def _repo_provider(repo: str) -> Optional[str]:
    return _REPO_PROVIDER.get(repo)
