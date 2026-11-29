"""Build the provider set from CINEINK_PROVIDERS (comma list).

  mock                       → all mock (tests, local dev)
  diffusers,openclip,kokoro,llm,ffmpeg → real providers (Vast)
Any capability without a real provider falls back to mock; ffmpeg is used for
motion whenever the binary exists.
"""
from __future__ import annotations

import logging
import shutil
from dataclasses import dataclass
from typing import Optional

from .config import Settings
from .modelstore import LazyProvider, ModelManager, device_vram_gb, revision_for, vram_for
from .providers import mock
from .providers.base import ConsistencyProvider, ImageProvider, MotionProvider, StoryProvider, VoiceProvider

log = logging.getLogger("cineink.registry")


@dataclass
class Registry:
    story: StoryProvider
    image: ImageProvider
    consistency: ConsistencyProvider
    voice: VoiceProvider
    motion: Optional[MotionProvider]
    manager: Optional[ModelManager] = None

    def names(self) -> dict[str, str]:
        return {
            "story": self.story.name, "image": self.image.name, "consistency": self.consistency.name,
            "voice": self.voice.name, "motion": self.motion.name if self.motion else "unavailable",
        }


def build(settings: Settings) -> Registry:
    want = {p.strip() for p in settings.providers.split(",") if p.strip()}
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    mode = settings.model_loading if settings.model_loading in ("eager", "lazy", "sequential") else "lazy"
    budget = settings.vram_budget_gb or max(4.0, (device_vram_gb() or 24.0) - 3.0)
    mgr = ModelManager(budget, sequential=mode == "sequential")
    reg.manager = mgr

    def lazy(key: str, factory, name: str, model: str, method=None):
        p = LazyProvider(key, factory, mgr, name=name, model=model, method=method, vram_gb=vram_for(key))
        if mode == "eager":
            p.get()  # load now (fails fast at boot)
        return p

    def short(repo: str) -> str:
        return f"{repo}@{(revision_for(repo) or 'main')[:7]}"

    if "diffusers" in want:
        def make_sdxl():
            from .providers.gpu import SDXLImage

            return SDXLImage(settings.sdxl_model)

        reg.image = lazy("diffusers", make_sdxl, "diffusers", f"{short(settings.sdxl_model)} + {short('h94/IP-Adapter')} ip-adapter-plus_sdxl_vit-h")
    if "openclip" in want:
        def make_clip():
            from .providers.gpu import OpenCLIPConsistency

            return OpenCLIPConsistency()

        reg.consistency = lazy("openclip", make_clip, "openclip", f"{short('laion/CLIP-ViT-H-14-laion2B-s32B-b79K')} (ViT-H-14)", method="openclip")
    if "kokoro" in want:
        def make_voice():
            from .providers.gpu import KokoroVoice

            return KokoroVoice()

        reg.voice = lazy("kokoro", make_voice, "kokoro", short("hexgrad/Kokoro-82M"))
    if "llm" in want:
        def make_llm():
            from .providers.gpu import LLMStory

            return LLMStory(settings.llm_model)

        reg.story = lazy("llm", make_llm, "llm", short(settings.llm_model))
    if shutil.which("ffmpeg"):
        from .providers.ffmpeg_motion import FFmpegMotion

        reg.motion = FFmpegMotion()
    else:
        log.warning("ffmpeg not on PATH — /v1/motion/render disabled")
    log.info("providers: %s", reg.names())
    return reg
