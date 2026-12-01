"""Environment-driven settings. See services/gpu/.env.example."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


_real_get = os.environ.get


def _env(name: str, default=None):
    """os.environ.get with surrounding whitespace removed: a CRLF .env (copied from a Windows checkout) must not put a stray carriage return (CR) into values."""
    v = _real_get(name, default)
    return v.strip() if isinstance(v, str) else v


def _f(name: str, default: float) -> float:
    try:
        return float(_env(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    token: str = field(default_factory=lambda: _env("CINEINK_WORKER_TOKEN", ""))
    allow_no_auth: bool = field(default_factory=lambda: _env("CINEINK_ALLOW_NO_AUTH") == "1")
    providers: str = field(default_factory=lambda: _env("CINEINK_PROVIDERS", "mock"))
    data_dir: Path = field(default_factory=lambda: Path(_env("CINEINK_DATA_DIR", "./data")))
    budget_usd: float = field(default_factory=lambda: _f("CINEINK_BUDGET_USD", 5.0))
    gpu_hourly_usd: float = field(default_factory=lambda: _f("CINEINK_GPU_HOURLY_USD", 0.0))
    cors_origins: list[str] = field(default_factory=lambda: [o.strip() for o in _env("CINEINK_CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()])
    sdxl_model: str = field(default_factory=lambda: _env("CINEINK_SDXL_MODEL", "stabilityai/stable-diffusion-xl-base-1.0"))
    llm_model: str = field(default_factory=lambda: _env("CINEINK_LLM_MODEL", "Qwen/Qwen2.5-1.5B-Instruct"))
    # Server-side job controls (enforced before any provider runs).
    max_jobs_per_hour: int = field(default_factory=lambda: int(_f("CINEINK_MAX_JOBS_PER_HOUR", 120)))
    max_concurrent: int = field(default_factory=lambda: max(1, int(_f("CINEINK_MAX_CONCURRENT", 1))))
    max_queue_wait_s: float = field(default_factory=lambda: _f("CINEINK_MAX_QUEUE_WAIT_S", 2.0))
    job_timeout_s: float = field(default_factory=lambda: _f("CINEINK_JOB_TIMEOUT_S", 180.0))
    disabled: bool = field(default_factory=lambda: _env("CINEINK_DISABLED") == "1")
    # eager | lazy | sequential  (see app/modelstore.py)
    model_loading: str = field(default_factory=lambda: _env("CINEINK_MODEL_LOADING", "lazy"))
    # VRAM budget for resident models (GB); 0 = device total minus 3 GB headroom for activations.
    vram_budget_gb: float = field(default_factory=lambda: _f("CINEINK_VRAM_BUDGET_GB", 0.0))

    @property
    def asset_dir(self) -> Path:
        return self.data_dir / "assets"

    @property
    def disable_flag(self) -> Path:
        return self.data_dir / "DISABLED"

    @property
    def evidence_path(self) -> Path:
        return self.data_dir / "evidence.jsonl"
