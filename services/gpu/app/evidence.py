"""Evidence log + budget guard.

Every job appends one JSON line: provider, model, GPU, wall-clock seconds, and
estimated cost = seconds × CINEINK_GPU_HOURLY_USD / 3600 (the operator enters the
real rented price). Jobs are refused once the estimate reaches the budget.
"""
from __future__ import annotations

import json
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator, Optional

from .schemas import EvidenceEntry


class BudgetExceeded(Exception):
    pass


def utcnow() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class JobRecord:
    def __init__(self, job_id: str, kind: str, provider: str, model: Optional[str], gpu: Optional[str]):
        self.job_id, self.kind, self.provider, self.model, self.gpu = job_id, kind, provider, model, gpu
        self.seconds = 0.0
        self.cost = 0.0
        self.vram_peak_mb: Optional[float] = None
        self.meta: Optional[dict] = None


class EvidenceLog:
    def __init__(self, path: Path, budget_usd: float, hourly_usd: float):
        self.path = path
        self.budget_usd = budget_usd
        self.hourly_usd = hourly_usd
        self._lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)

    def entries(self) -> list[EvidenceEntry]:
        if not self.path.exists():
            return []
        out = []
        for line in self.path.read_text(encoding="utf-8").splitlines():
            if line.strip():
                out.append(EvidenceEntry.model_validate_json(line))
        return out

    def spent(self) -> float:
        return round(sum(e.est_cost_usd for e in self.entries()), 6)

    def _append(self, e: EvidenceEntry) -> None:
        with self._lock, self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(e.dump()) + "\n")

    @contextmanager
    def job(self, kind: str, provider: str, model: Optional[str], gpu: Optional[str], log: bool = True) -> Iterator[JobRecord]:
        """Time a job and log it. `log=False` for mock providers (nothing GPU-related to evidence)."""
        if log and self.hourly_usd > 0 and self.spent() >= self.budget_usd:
            raise BudgetExceeded(f"Estimated spend ${self.spent():.2f} reached budget ${self.budget_usd:.2f}")
        rec = JobRecord(f"job-{uuid.uuid4().hex[:12]}", kind, provider, model, gpu)
        started = utcnow()
        t0 = time.perf_counter()
        ok, note = True, None
        try:
            yield rec
        except Exception as e:  # noqa: BLE001 — logged then re-raised
            ok, note = False, f"{type(e).__name__}: {str(e)[:200]}"
            raise
        finally:
            rec.seconds = round(time.perf_counter() - t0, 3)
            rec.cost = round(rec.seconds * self.hourly_usd / 3600, 6)
            if log:
                self._append(
                    EvidenceEntry(
                        job_id=rec.job_id, kind=kind, provider=provider, model=model, gpu=gpu,
                        started_at=started, seconds=rec.seconds, est_cost_usd=rec.cost, ok=ok, note=note,
                        vram_peak_mb=rec.vram_peak_mb, meta=rec.meta,
                    )
                )
