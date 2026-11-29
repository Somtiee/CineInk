"""Provider interfaces. Each capability has one active provider chosen by CINEINK_PROVIDERS.

Providers are synchronous (called in a worker thread under the single-job lock).
`gpu_backed` decides whether jobs are written to the evidence log.
"""
from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Optional, Protocol

from ..schemas import Box, ConsistencyRequest, MotionRequest, RenderRequest, Screenplay, StoryInput, VoiceRequest

_SAFE = re.compile(r"^[\w.-]{1,128}$")


class AssetStore:
    """Files served at /assets/{name}. Only local asset URLs are ever resolved (no SSRF)."""

    def __init__(self, root: Path):
        self.root = root
        root.mkdir(parents=True, exist_ok=True)

    def new_path(self, ext: str) -> tuple[str, Path]:
        name = f"{uuid.uuid4().hex[:16]}.{ext}"
        return f"/assets/{name}", self.root / name

    def resolve(self, url: str) -> Path:
        if not url.startswith("/assets/"):
            raise ValueError("Only worker asset URLs (/assets/...) are accepted.")
        name = url.removeprefix("/assets/")
        if not _SAFE.match(name):
            raise ValueError("Invalid asset name.")
        p = self.root / name
        if not p.is_file():
            raise FileNotFoundError(name)
        return p


class Provider(Protocol):
    name: str
    model: Optional[str]
    gpu_backed: bool


class StoryProvider(Provider, Protocol):
    def direct(self, inp: StoryInput) -> Screenplay: ...


class ImageProvider(Provider, Protocol):
    def render(self, req: RenderRequest, out: Path, ip_image: Optional[Path]) -> None: ...


class ConsistencyProvider(Provider, Protocol):
    method: str

    def score(self, anchor: Path, candidates: list[Path], anchor_box: Optional[Box] = None,
              candidate_boxes: Optional[list[Optional[Box]]] = None) -> list[float]: ...


def crop_box(img, box: Optional[Box]):
    """Crop a PIL image to a relative box (the character region). None = whole image."""
    if box is None:
        return img
    w, h = img.size
    left = min(w - 1, max(0, int(box.x * w)))
    top = min(h - 1, max(0, int(box.y * h)))
    right = min(w, max(left + 1, round((box.x + box.w) * w)))
    bottom = min(h, max(top + 1, round((box.y + box.h) * h)))
    return img.crop((left, top, right, bottom))


class VoiceProvider(Provider, Protocol):
    def synthesize(self, req: VoiceRequest, out: Path) -> float:
        """Write WAV to `out`; return duration seconds."""
        ...


class MotionProvider(Provider, Protocol):
    def render(self, req: MotionRequest, images: list[Path], audio: list[Optional[Path]], out: Path) -> float:
        """Write MP4 to `out`; return duration seconds."""
        ...


def gpu_name() -> Optional[str]:
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return torch.cuda.get_device_name(0)
    except Exception:  # noqa: BLE001 — torch absent on CPU dev machines
        pass
    return None


__all__ = [
    "AssetStore", "Provider", "StoryProvider", "ImageProvider", "ConsistencyProvider",
    "VoiceProvider", "MotionProvider", "gpu_name", "crop_box", "ConsistencyRequest",
]
