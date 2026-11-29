"""Real GPU providers (Vast.ai only). Heavy imports happen lazily in __init__ so the
service and tests run on machines without torch. NOT exercised by CI — verified on
the first Vast session (see docs/BUILD_STATE.md).
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Optional

from ..schemas import RenderRequest, Screenplay, StoryInput, VoiceRequest
from .base import gpu_name


# Sampler name -> (diffusers scheduler class, config overrides). Pure data so it is
# testable without diffusers installed (tests/test_sdxl_settings.py).
SAMPLERS: dict[str, tuple[str, dict]] = {
    "dpmpp_2m_karras": ("DPMSolverMultistepScheduler", {"algorithm_type": "dpmsolver++", "use_karras_sigmas": True}),
    "euler_a": ("EulerAncestralDiscreteScheduler", {}),
    "ddim": ("DDIMScheduler", {}),
}
DEFAULT_SAMPLER = "dpmpp_2m_karras"


def sdxl_call_kwargs(req: RenderRequest) -> dict:
    """Map a RenderRequest onto StableDiffusionXLPipeline.__call__ keyword arguments.

    SDXL has two text encoders: `prompt` feeds CLIP ViT-L, `prompt_2` feeds
    OpenCLIP bigG. The Cineink compiler puts content (shot, subject, action,
    environment) in `prompt` and look (medium, linework, lighting, palette) in
    `prompt_2`, so neither 77-token window is silently truncated.
    """
    kw: dict = dict(
        prompt=req.prompt,
        negative_prompt=req.negative,
        width=req.width,
        height=req.height,
        num_inference_steps=req.steps,
        guidance_scale=req.guidance,
    )
    if req.prompt2:
        kw["prompt_2"] = req.prompt2
    if req.negative2:
        kw["negative_prompt_2"] = req.negative2
    return kw


def ip_scale_spec(scale: float):
    """CINEINK_IP_TARGET=up applies IP-Adapter only to the UNet up-blocks (appearance), leaving the
    down/mid blocks (layout) to the text prompt: the InstantStyle per-block technique supported by
    diffusers' set_ip_adapter_scale. GPU finding 2026-11-29: at full-block injection, IP-Adapter Plus
    copied the anchor's pose and empty backdrop into every scene."""
    import os

    if os.environ.get("CINEINK_IP_TARGET", "all") == "up":
        return {"up": {"block_0": [scale, scale, scale], "block_1": [scale, scale, scale]}}
    return scale


def _deadline_callback(pipe, step, timestep, callback_kwargs):
    """Abort the denoising loop at the job deadline (CINEINK_JOB_TIMEOUT_S) or on POST /v1/jobs/cancel."""
    from ..guards import check_deadline

    check_deadline()
    return callback_kwargs


class SDXLImage:
    """SDXL base + optional IP-Adapter Plus (ViT-H) for character identity."""

    name, gpu_backed = "diffusers", True

    def __init__(self, model_id: str) -> None:
        import torch
        from diffusers import StableDiffusionXLPipeline
        from transformers import CLIPVisionModelWithProjection

        from ..modelstore import revision_for

        self.torch = torch
        rev, ip_rev = revision_for(model_id), revision_for("h94/IP-Adapter")
        self.model = f"{model_id}@{(rev or 'main')[:7]} + h94/IP-Adapter@{(ip_rev or 'main')[:7]} ip-adapter-plus_sdxl_vit-h"
        self.revision = f"{rev}+{ip_rev}"
        # Load in fp16 and verify: newer diffusers/transformers renamed torch_dtype -> dtype,
        # and an ignored kwarg would silently load fp32 (twice the VRAM).
        encoder = CLIPVisionModelWithProjection.from_pretrained("h94/IP-Adapter", subfolder="models/image_encoder", revision=ip_rev, torch_dtype=torch.float16)
        self.pipe = StableDiffusionXLPipeline.from_pretrained(
            model_id, image_encoder=encoder, torch_dtype=torch.float16, variant="fp16", use_safetensors=True, revision=rev
        ).to("cuda", torch.float16)
        self.pipe.load_ip_adapter("h94/IP-Adapter", subfolder="sdxl_models", weight_name="ip-adapter-plus_sdxl_vit-h.safetensors", revision=ip_rev)
        assert next(self.pipe.unet.parameters()).dtype == torch.float16, "UNet did not load in fp16"
        self.pipe.set_progress_bar_config(disable=True)
        self.gpu = gpu_name()

    def _use_sampler(self, sampler: Optional[str]) -> None:
        import diffusers

        name = sampler or DEFAULT_SAMPLER
        if getattr(self, "_sampler", None) == name:
            return
        cls_name, overrides = SAMPLERS[name]
        cls = getattr(diffusers, cls_name)
        self.pipe.scheduler = cls.from_config(self.pipe.scheduler.config, **overrides)
        self._sampler = name

    def render(self, req: RenderRequest, out: Path, ip_image: Optional[Path]) -> None:
        from PIL import Image

        self._use_sampler(req.sampler)
        g = self.torch.Generator("cuda").manual_seed(req.seed)
        kwargs = sdxl_call_kwargs(req)
        kwargs["generator"] = g
        kwargs["callback_on_step_end"] = _deadline_callback
        if ip_image is not None and req.ip_adapter_scale > 0:
            self.pipe.set_ip_adapter_scale(ip_scale_spec(req.ip_adapter_scale))
            kwargs["ip_adapter_image"] = Image.open(ip_image).convert("RGB")
        else:
            # IP-Adapter is loaded; feed a neutral image at scale 0 so the pipeline stays valid.
            self.pipe.set_ip_adapter_scale(0.0)
            kwargs["ip_adapter_image"] = Image.new("RGB", (224, 224), (128, 128, 128))
        self.pipe(**kwargs).images[0].save(out, "PNG")


class OpenCLIPConsistency:
    name, gpu_backed, method = "openclip", True, "openclip"

    def __init__(self) -> None:
        import open_clip
        import torch

        self.torch = torch
        from huggingface_hub import hf_hub_download

        from ..modelstore import revision_for

        repo = "laion/CLIP-ViT-H-14-laion2B-s32B-b79K"
        rev = revision_for(repo)
        self.model = f"{repo}@{(rev or 'main')[:7]} (ViT-H-14)"
        self.revision = rev
        # Download the exact pinned checkpoint, then hand open_clip the local file.
        ckpt = hf_hub_download(repo, "open_clip_model.safetensors", revision=rev)
        self.clip, _, self.preprocess = open_clip.create_model_and_transforms("ViT-H-14", pretrained=ckpt, device="cuda", precision="fp16")
        self.clip.eval()
        self.gpu = gpu_name()

    def score(self, anchor: Path, candidates: list[Path], anchor_box=None, candidate_boxes=None) -> list[float]:
        """Cosine similarity of OpenCLIP embeddings of the character REGIONS — a proxy, not identity."""
        from PIL import Image

        from .base import crop_box

        boxes = [anchor_box, *(candidate_boxes or [None] * len(candidates))]
        imgs = [self.preprocess(crop_box(Image.open(p).convert("RGB"), b)) for p, b in zip([anchor, *candidates], boxes)]
        with self.torch.no_grad(), self.torch.autocast("cuda"):
            f = self.clip.encode_image(self.torch.stack(imgs).to("cuda"))
            f = f / f.norm(dim=-1, keepdim=True)
        return [round(float(x), 4) for x in (f[1:] @ f[0]).tolist()]


class KokoroVoice:
    name, gpu_backed = "kokoro", True

    def __init__(self) -> None:
        from kokoro import KPipeline

        from huggingface_hub import snapshot_download

        from ..modelstore import revision_for

        rev = revision_for("hexgrad/Kokoro-82M")
        # KPipeline cannot take a revision; pre-cache the pinned snapshot and record it.
        snapshot_download("hexgrad/Kokoro-82M", revision=rev)
        self.model = f"hexgrad/Kokoro-82M@{(rev or 'main')[:7]}"
        self.revision = rev
        self.pipes: dict[str, object] = {}
        self.KPipeline = KPipeline
        self.gpu = gpu_name()

    def synthesize(self, req: VoiceRequest, out: Path) -> float:
        import numpy as np
        import soundfile as sf

        lang = req.voice.kokoro_voice[0]  # 'a' American, 'b' British
        pipe = self.pipes.setdefault(lang, self.KPipeline(lang_code=lang))
        chunks = [audio for _, _, audio in pipe(req.text, voice=req.voice.kokoro_voice, speed=req.voice.speed)]  # type: ignore[operator]
        wav = np.concatenate([np.asarray(c) for c in chunks]) if chunks else np.zeros(2400)
        sf.write(out, wav, 24000)
        return len(wav) / 24000


_STORY_SYSTEM = """You are a comic screenwriter. Convert the story into JSON ONLY, no prose, no markdown fences.

Schema (strict):
{
  "synopsis": str,                                 // 3-4 sentences summarising the whole story
  "logline": str,                                  // one sentence
  "characters": [{
    "name": str, "species": str,
    "age": str, "build": str, "face": str, "hair": str, "eyes": str, "skin": str, "outfit": str,
    "accessories": [str],
    "silhouette": str,                             // how the shape reads at a glance
    "palette": [hex x4]                            // "#RRGGBB" strings
  }],
  "scenes": [{
    "title": str, "location": str, "summary": str,
    "timeOfDay": "dawn|day|dusk|night",
    "mood": str,
    "environment": str,                            // what the place looks like, visually
    "lighting": str,                               // short lighting cue for the Art Director
    "palette": [hex],                              // 2-6 scene colours
    "continuity": [str],                           // locked facts that must appear
    "panels": [{
      "shot": "establishing|wide|medium|close|extreme-close|over-shoulder|low-angle|high-angle",
      "camera": "static|push-in|pull-out|pan-left|pan-right|tilt-up|tilt-down",
      "characters": [name, ...],
      "action": str,
      "dialogue": [{"speaker": name or null, "text": str, "kind": "speech|thought|caption|sfx"}],
      "durationSec": 3-9
    }]
  }]
}

Rules:
- Use EXACTLY N scenes and 2-5 panels per scene.
- Characters must be original — no real people, no franchise names.
- All-ages content: no sexual, graphic or extreme-violence material.
- Return VALID JSON only. Do not wrap in ``` or add commentary.
"""


_STORY_RETRY_SYSTEM = _STORY_SYSTEM + "\n\nYour previous output was invalid JSON or failed validation. Fix it. Output ONLY the corrected JSON object."


class LLMStory:
    """Small instruct LLM → JSON beat sheet → validated Screenplay."""

    name, gpu_backed = "llm", True

    def __init__(self, model_id: str) -> None:
        import torch
        from transformers import AutoModelForCausalLM, AutoTokenizer

        from ..modelstore import revision_for

        self.torch = torch
        rev = revision_for(model_id)
        self.model = f"{model_id}@{(rev or 'main')[:7]}"
        self.revision = rev
        self.tok = AutoTokenizer.from_pretrained(model_id, revision=rev)
        self.lm = AutoModelForCausalLM.from_pretrained(model_id, torch_dtype=torch.float16, device_map="cuda", revision=rev).half()
        self.gpu = gpu_name()

    def direct(self, inp: StoryInput) -> Screenplay:
        """Generate → extract JSON → validate → retry once with the prior error on failure."""
        last_err: Optional[str] = None
        for attempt in range(2):
            system = _STORY_SYSTEM if attempt == 0 else _STORY_RETRY_SYSTEM
            user = f"N={inp.target_scenes}. Audience: {inp.audience or 'all-ages'}. Title: {inp.title}. Genre: {inp.genre}. Tone: {inp.tone}.\n\n{inp.text}"
            if last_err:
                user = f"Previous error: {last_err}\n\n{user}"
            msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
            ids = self.tok.apply_chat_template(msgs, add_generation_prompt=True, return_tensors="pt").to("cuda")
            with self.torch.no_grad():
                out = self.lm.generate(ids, max_new_tokens=3500, do_sample=False)
            text = self.tok.decode(out[0][ids.shape[1]:], skip_special_tokens=True)
            try:
                return beats_to_screenplay(inp, _extract_json(text))
            except Exception as e:  # noqa: BLE001 — one retry allowed before surfacing to HTTP 422
                last_err = str(e)[:300]
        # If both attempts failed, the caller (FastAPI route) turns this into a 422 and the UI
        # offers the in-browser deterministic director explicitly (never silently).
        raise ValueError(f"LLM structured output failed after retry: {last_err}")


def _extract_json(text: str) -> dict:
    """Pull the first balanced-brace JSON object out of a text blob."""
    # Common case: the model returned raw JSON.
    stripped = text.strip()
    if stripped.startswith("{"):
        try:
            return json.loads(stripped)
        except json.JSONDecodeError:
            pass
    # Strip markdown fences.
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    if fenced:
        return json.loads(fenced.group(1))
    # Balanced-brace scan.
    depth = 0
    start = -1
    for i, ch in enumerate(text):
        if ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start >= 0:
                return json.loads(text[start : i + 1])
    raise ValueError("LLM returned no JSON object")


def beats_to_screenplay(inp: StoryInput, j: dict) -> Screenplay:
    """Assemble + validate. Raises pydantic.ValidationError on bad LLM output (→ HTTP 422).

    Also constructs the Production Bible from locked character/environment fields so the
    Art Director has a consistent source of truth, independent of scene free-text.
    """
    import hashlib

    def slug(s: str) -> str:
        return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48] or "item"

    def hex_list(xs, default=("#222222", "#E8B04B")) -> list[str]:
        out = [str(x) for x in (xs or []) if isinstance(x, str) and re.match(r"^#[0-9a-fA-F]{6}$", x)]
        return out[:6] if out else list(default)

    chars = []
    for i, c in enumerate(j.get("characters", [])):
        name = str(c.get("name", f"Character {i + 1}")).strip() or f"Character {i + 1}"
        palette = hex_list(c.get("palette"))
        accessories = [str(a) for a in c.get("accessories", []) if isinstance(a, str)]
        chars.append({
            "id": f"char-{slug(name)}", "name": name, "role": "protagonist" if i == 0 else "support",
            "species": c.get("species", "human"),
            "dna": {
                "seed": int(hashlib.sha1(name.encode()).hexdigest()[:7], 16),
                "age": c.get("age", ""), "build": c.get("build", ""), "face": c.get("face", ""),
                "hair": c.get("hair", ""), "eyes": c.get("eyes", ""), "skin": c.get("skin", ""),
                "outfit": c.get("outfit", ""), "accessories": accessories,
                "silhouette": c.get("silhouette", "distinct readable silhouette"),
                "palette": palette, "expression": "determined",
            },
            "voice": {"kokoroVoice": "af_heart", "speed": 1, "pitch": 1}, "anchor": None,
        })
    by_name = {c["name"].lower(): c["id"] for c in chars}
    pid = f"proj-{slug(inp.title)}"
    scenes = []
    env_defs: dict[str, dict] = {}
    for si, s in enumerate(j.get("scenes", [])):
        panels = []
        for pi, p in enumerate(s.get("panels", [])):
            raw_dur = float(p.get("durationSec", 4))
            dur = min(9.0, max(3.0, raw_dur))
            panels.append({
                "id": f"{pid}-s{si + 1}-p{pi + 1}", "index": pi, "shot": p.get("shot", "medium"), "camera": p.get("camera", "static"),
                "characterIds": [by_name[n.lower()] for n in p.get("characters", []) if isinstance(n, str) and n.lower() in by_name],
                "action": p.get("action", ""),
                "dialogue": [{"characterId": by_name.get(str(d.get("speaker") or "").lower()), "text": d.get("text", ""), "kind": d.get("kind", "speech")}
                             for d in p.get("dialogue", []) if d.get("text")],
                "durationSec": dur, "art": None, "takes": [], "consistency": None,
            })
        location = str(s.get("location", f"Scene {si + 1}")).strip() or f"Scene {si + 1}"
        scene_palette = hex_list(s.get("palette"), default=())
        continuity = [str(x) for x in s.get("continuity", []) if isinstance(x, str)]
        total_dur = round(sum(float(p["durationSec"]) for p in panels), 1)
        scenes.append({
            "id": f"{pid}-s{si + 1}", "index": si, "title": s.get("title", location),
            "location": location, "timeOfDay": s.get("timeOfDay", "night"), "mood": s.get("mood", ""),
            "summary": s.get("summary", ""), "environment": s.get("environment", ""),
            "lighting": s.get("lighting", ""), "palette": scene_palette, "continuity": continuity,
            "approved": False, "estimatedDurationSec": total_dur, "panels": panels,
        })
        env_defs.setdefault(location.lower(), {
            "id": f"env-{slug(location)}", "name": location,
            "summary": s.get("environment") or s.get("summary", ""),
            "palette": scene_palette if len(scene_palette) >= 2 else ["#2c2c3a", "#e9b86e"],
            "lighting": s.get("lighting", ""), "props": [],
        })

    style = {
        "id": inp.illustration_style or "ink-lantern",
        "name": "Ink & Lantern",
        "positive": "graphic novel illustration, bold clean ink lines, cel shading, dramatic cinematic lighting, limited palette, halftone shadows, highly detailed",
        "negative": "nsfw, nude, gore, photo, 3d render, blurry, text, watermark",
    }
    bible = {
        "version": 1,
        "synopsis": j.get("synopsis", ""),
        "audience": inp.audience or "all-ages",
        "illustrationStyle": style,
        "characters": [
            {
                **c,
                "lockedPhrase": ", ".join(
                    bit for bit in [
                        f'{c["name"]}, {c["dna"]["age"]}, {c["dna"]["build"]}'.rstrip(", "),
                        c["dna"]["hair"], f'{c["dna"]["eyes"]} eyes', c["dna"]["skin"], c["dna"]["outfit"],
                        *c["dna"]["accessories"],
                    ] if bit
                ),
                "continuity": [f'Silhouette: {c["dna"]["silhouette"]}', f'Palette: {", ".join(c["dna"]["palette"])}'],
            }
            for c in chars
        ],
        "environments": list(env_defs.values()),
        "cameraRules": [
            "Open each scene on an establishing shot.",
            "Push in for emotional beats; pan for travel; hold for dialogue.",
        ],
        "lightingRules": ["Match scene timeOfDay; no midday sun in night scenes."],
        "continuityRules": [
            "Character silhouette and palette must match the locked phrase.",
            "Original characters only — no real people, no franchise references.",
        ],
        "propsCatalog": [],
        "locked": True,
    }

    from ..schemas import Screenplay as SP

    return SP.model_validate({
        "id": pid, "title": inp.title, "logline": j.get("logline", inp.title),
        "synopsis": j.get("synopsis", ""), "style": style,
        "characters": chars, "scenes": scenes, "bible": bible,
    })
