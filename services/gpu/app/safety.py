"""Content safeguard — mirrors apps/web/src/lib/safety.ts. Worker re-checks everything."""
from __future__ import annotations

import re

_BLOCK = [
    re.compile(r"\b(nsfw|porn\w*|nude|naked|nudity|sex(?:ual|ually)?|erotic\w*|fetish\w*|hentai)\b", re.I),
    re.compile(r"\b(gore|dismember\w*|decapitat\w*|disembowel\w*)\b", re.I),
    re.compile(r"\b(child|minor|underage|loli|shota)\b[^.]{0,40}\b(sexy|nude|naked|erotic|sexual)\b", re.I),
    re.compile(r"\b(suicide method|how to make a bomb|nerve agent)\b", re.I),
]
_PROTECTED = [
    re.compile(r"\b(mickey mouse|spider-?man|batman|superman|pikachu|harry potter|darth vader|elsa|mario|sonic the hedgehog)\b", re.I),
    re.compile(r"\b(taylor swift|elon musk|donald trump|joe biden|barack obama|beyonc[eé])\b", re.I),
]


def check_content(text: str) -> list[str]:
    reasons: list[str] = []
    if any(r.search(text) for r in _BLOCK):
        reasons.append("Contains content outside CINEINK's all-ages creative guidelines.")
    if any(r.search(text) for r in _PROTECTED):
        reasons.append("References a real person or existing franchise character — CINEINK only produces original characters.")
    return reasons

