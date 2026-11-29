"""Deterministic CPU mock providers for tests and LOCAL mode. Output is labelled source='mock'."""
from __future__ import annotations

import hashlib
import math
import re
import struct
import wave
from pathlib import Path
from typing import Optional

import numpy as np
from PIL import Image, ImageDraw

from ..schemas import (
    ArtStyle, Character, CharacterDNA, DialogueLine, MotionRequest, Panel, RenderRequest, Scene,
    Screenplay, StoryInput, VoiceRequest, VoiceSpec,
)


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48] or "item"


class MockStory:
    name, model, gpu_backed = "mock", None, False

    def direct(self, inp: StoryInput) -> Screenplay:
        paras = [p.strip() for p in re.split(r"\n\s*\n", inp.text) if p.strip()]
        n = inp.target_scenes
        while len(paras) < n:
            paras.append(paras[-1])
        chunks = [" ".join(paras[i::n]) for i in range(n)]
        cast = inp.cast or []
        chars = [
            Character(
                id=f"char-{_slug(c.name)}", name=c.name, role="protagonist" if i == 0 else "support", species=c.species,
                dna=CharacterDNA(seed=int(hashlib.sha1(c.name.encode()).hexdigest()[:7], 16), age="adult", build="average", face="", hair="",
                                 eyes="", skin="", outfit="", accessories=[], silhouette="", palette=["#222222", "#E8B04B"], expression="neutral"),
                voice=VoiceSpec(kokoro_voice="af_heart", speed=1, pitch=1), anchor=None,
            )
            for i, c in enumerate(cast)
        ] or [Character(id="char-narrator", name="Narrator", role="protagonist", species="human",
                        dna=CharacterDNA(seed=1, age="adult", build="", face="", hair="", eyes="", skin="", outfit="", accessories=[],
                                         silhouette="", palette=["#222222", "#E8B04B"], expression=""),
                        voice=VoiceSpec(kokoro_voice="af_heart", speed=1, pitch=1), anchor=None)]
        pid = f"proj-{_slug(inp.title)}"
        scenes = [
            Scene(
                id=f"{pid}-s{i + 1}", index=i, title=f"Scene {i + 1}", location=f"Scene {i + 1}", time_of_day="night", mood="quiet",
                summary=chunk[:140],
                panels=[Panel(id=f"{pid}-s{i + 1}-p1", index=0, shot="wide", camera="static", character_ids=[], action=chunk[:200],
                              dialogue=[DialogueLine(character_id=None, text=chunk[:120], kind="caption")], duration_sec=4, art=None)],
            )
            for i, chunk in enumerate(chunks)
        ]
        return Screenplay(id=pid, title=inp.title, logline=paras[0][:140],
                          style=ArtStyle(id="mock", name="Mock", positive="", negative=""), characters=chars, scenes=scenes)


class MockImage:
    name, model, gpu_backed = "mock", None, False

    def render(self, req: RenderRequest, out: Path, ip_image: Optional[Path]) -> None:
        rng = np.random.default_rng(req.seed)
        img = Image.new("RGB", (req.width, req.height), tuple(int(x) for x in rng.integers(20, 90, 3)))
        d = ImageDraw.Draw(img)
        for _ in range(12):
            x, y = rng.integers(0, req.width), rng.integers(0, req.height)
            r = int(rng.integers(10, 120))
            d.ellipse([x - r, y - r, x + r, y + r], outline=tuple(int(v) for v in rng.integers(120, 255, 3)), width=4)
        d.text((12, 12), f"MOCK seed={req.seed}", fill=(255, 255, 255))
        img.save(out, "PNG")


class MockConsistency:
    name, model, gpu_backed, method = "mock", None, False, "mock"

    def score(self, anchor: Path, candidates: list[Path], anchor_box=None, candidate_boxes=None) -> list[float]:
        from .base import crop_box

        def hist(p: Path, box) -> np.ndarray:
            a = np.asarray(crop_box(Image.open(p).convert("RGB"), box).resize((64, 64))) // 64
            h = np.bincount((a[..., 0] * 16 + a[..., 1] * 4 + a[..., 2]).ravel(), minlength=64).astype(float)
            return h / h.sum()

        boxes = candidate_boxes or [None] * len(candidates)
        ref = hist(anchor, anchor_box)
        return [round(float(np.minimum(ref, hist(c, b)).sum()), 4) for c, b in zip(candidates, boxes)]


class MockVoice:
    name, model, gpu_backed = "mock", None, False

    def synthesize(self, req: VoiceRequest, out: Path) -> float:
        sr = 24000
        dur = min(8.0, 0.06 * len(req.text) / req.voice.speed + 0.3)
        n = int(sr * dur)
        with wave.open(str(out), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sr)
            w.writeframes(b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * 220 * i / sr))) for i in range(n)))
        return dur


__all__ = ["MockStory", "MockImage", "MockConsistency", "MockVoice", "MotionRequest"]
