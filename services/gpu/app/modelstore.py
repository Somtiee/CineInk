"""Model revisions + VRAM-aware lazy loading (Prompt 7).

- `revision_for(repo)` returns the Hub commit SHA pinned in models.json, so every
  provider loads exactly the weights recorded in the evidence log.
- `ModelManager` loads GPU providers on first use and, when the estimated VRAM of
  the resident models plus the next one exceeds the budget, unloads the least
  recently used ones first ("load models sequentially when necessary").
  CINEINK_MODEL_LOADING: eager (load all at boot) | lazy (default) | sequential
  (only one GPU model resident at a time).
"""
from __future__ import annotations

import gc
import json
import logging
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Any, Callable, Optional

log = logging.getLogger("cineink.models")
MANIFEST = Path(__file__).resolve().parents[1] / "models.json"


@lru_cache(maxsize=1)
def _manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def revision_for(repo: str) -> Optional[str]:
    for m in _manifest()["models"]:
        if m["repo"] == repo:
            return m.get("revision")
    return None


def vram_for(provider: str) -> float:
    """Estimated VRAM (GB) of every model a provider loads (models.json `vramGb`)."""
    return float(sum(m["vramGb"] for m in _manifest()["models"] if m["provider"] == provider))


def free_cuda_cache() -> None:
    gc.collect()
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:  # noqa: BLE001 — torch absent on CPU machines
        pass


def reset_peak_vram() -> None:
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            torch.cuda.reset_peak_memory_stats()
    except Exception:  # noqa: BLE001
        pass


def peak_vram_mb() -> Optional[float]:
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return round(torch.cuda.max_memory_allocated() / 2**20, 1)
    except Exception:  # noqa: BLE001
        pass
    return None


def device_vram_gb() -> Optional[float]:
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return torch.cuda.get_device_properties(0).total_memory / 2**30
    except Exception:  # noqa: BLE001
        pass
    return None


class ModelManager:
    def __init__(self, budget_gb: float, sequential: bool = False, on_unload: Callable[[], None] = free_cuda_cache):
        self.budget_gb = budget_gb
        self.sequential = sequential
        self.on_unload = on_unload
        self.lock = threading.RLock()
        self.resident: dict[str, "LazyProvider"] = {}
        self.loads: list[dict[str, Any]] = []  # history for /v1/capabilities and the runbook evidence

    def make_room(self, p: "LazyProvider") -> None:
        others = [q for q in self.resident.values() if q is not p]
        if self.sequential:
            victims = others
        else:
            victims = []
            used = sum(q.vram_gb for q in others)
            for q in sorted(others, key=lambda q: q.last_used):
                if used + p.vram_gb <= self.budget_gb:
                    break
                victims.append(q)
                used -= q.vram_gb
        for q in victims:
            q.unload()

    def status(self) -> dict[str, Any]:
        return {"resident": sorted(self.resident), "budgetGb": round(self.budget_gb, 1), "sequential": self.sequential, "loads": self.loads[-20:]}


class LazyProvider:
    """Stands in for a provider; constructs it on first real use. name/model are static."""

    def __init__(self, key: str, factory: Callable[[], Any], manager: ModelManager, *, name: str, model: Optional[str],
                 gpu_backed: bool = True, method: Optional[str] = None, vram_gb: float = 0.0, revision: Optional[str] = None):
        self.key, self._factory, self._mgr = key, factory, manager
        self.name, self.model, self.gpu_backed, self.vram_gb, self.revision = name, model, gpu_backed, vram_gb, revision
        if method is not None:
            self.method = method
        self._inst: Any = None
        self.last_used = 0.0

    @property
    def loaded(self) -> bool:
        return self._inst is not None

    def get(self) -> Any:
        with self._mgr.lock:
            if self._inst is None:
                self._mgr.make_room(self)
                t0 = time.perf_counter()
                self._inst = self._factory()
                secs = round(time.perf_counter() - t0, 2)
                self._mgr.resident[self.key] = self
                self._mgr.loads.append({"provider": self.key, "seconds": secs, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
                log.info("loaded %s in %.1fs", self.key, secs)
            self.last_used = time.monotonic()
            return self._inst

    def unload(self) -> None:
        with self._mgr.lock:
            if self._inst is None:
                return
            self._inst = None
            self._mgr.resident.pop(self.key, None)
            self._mgr.on_unload()
            log.info("unloaded %s", self.key)

    def __getattr__(self, attr: str):  # render / score / synthesize / direct
        if attr.startswith("_"):
            raise AttributeError(attr)
        return getattr(self.get(), attr)
