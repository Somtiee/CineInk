"""Worker telemetry for GPU Connect (`GET /v1/system`). Every value is read, never estimated:
nvidia-smi for GPUs, torch for CUDA visibility, the Hugging Face cache for weights, the OS for disk."""
from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Optional

from .modelstore import MANIFEST

QUERY = "index,name,memory.total,memory.used,utilization.gpu,driver_version"


def _num(v: str) -> Optional[float]:
    try:
        return float(v)
    except ValueError:
        return None


def gpus() -> tuple[list[dict], Optional[str], Optional[str]]:
    exe = shutil.which("nvidia-smi")
    if not exe:
        return [], None, None
    try:
        r = subprocess.run([exe, f"--query-gpu={QUERY}", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=10, shell=False)
        head = subprocess.run([exe], capture_output=True, text=True, timeout=10, shell=False).stdout
    except (OSError, subprocess.TimeoutExpired):
        return [], None, None
    out = []
    driver = None
    for line in r.stdout.strip().splitlines():
        c = [x.strip() for x in line.split(",")]
        if len(c) < 6:
            continue
        driver = c[5]
        out.append({"index": int(c[0]) if c[0].isdigit() else len(out), "name": c[1], "memoryTotalMb": _num(c[2]),
                    "memoryUsedMb": _num(c[3]), "utilizationPct": _num(c[4])})
    cuda = head.split("CUDA Version:")[1].split()[0].strip("|") if "CUDA Version:" in head else None
    return out, driver, cuda


def torch_cuda() -> dict:
    try:
        import torch  # type: ignore

        return {"torchVersion": torch.__version__, "torchCuda": torch.version.cuda, "cudaAvailable": bool(torch.cuda.is_available())}
    except Exception:  # noqa: BLE001 — CPU-only / mock installs have no torch
        return {"torchVersion": None, "torchCuda": None, "cudaAvailable": False}


def weights() -> dict[str, Optional[bool]]:
    """repo -> True (first listed file cached at the pinned revision) | False | None (cannot tell)."""
    try:
        from huggingface_hub import try_to_load_from_cache  # type: ignore
    except Exception:  # noqa: BLE001
        return {m["repo"]: None for m in json.loads(MANIFEST.read_text(encoding="utf-8"))["models"]}
    out: dict[str, Optional[bool]] = {}
    for m in json.loads(MANIFEST.read_text(encoding="utf-8"))["models"]:
        try:
            hit = try_to_load_from_cache(m["repo"], m["files"][0], revision=m.get("revision"))
            out[m["repo"]] = isinstance(hit, str)
        except Exception:  # noqa: BLE001
            out[m["repo"]] = None
    return out


def disk(path: Path) -> dict:
    try:
        path.mkdir(parents=True, exist_ok=True)
        u = shutil.disk_usage(path)
        return {"diskFreeGb": round(u.free / 2**30, 1), "diskTotalGb": round(u.total / 2**30, 1)}
    except OSError:
        return {"diskFreeGb": None, "diskTotalGb": None}


def system_info(data_dir: Path, version: str, providers: dict[str, str]) -> dict:
    g, driver, cuda = gpus()
    return {"workerVersion": version, "providers": providers, "gpus": g, "driverVersion": driver, "driverCudaVersion": cuda,
            **torch_cuda(), **disk(data_dir), "weights": weights(), "ffmpeg": shutil.which("ffmpeg") is not None}
