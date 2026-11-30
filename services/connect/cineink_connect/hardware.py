"""Local hardware and environment discovery (`python -m cineink_connect doctor`).

Only NVIDIA CUDA GPUs are detected and supported. AMD, Apple Silicon and Intel GPUs are reported as
"not supported" rather than guessed at. Nothing here is estimated: a value is either read from a tool
or reported as unavailable.
"""
from __future__ import annotations

import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Callable, Optional

QUERY = "index,name,memory.total,memory.used,utilization.gpu,driver_version"
MIN_PY, MAX_PY = (3, 10), (3, 12)  # services/gpu/models.json "python"


def _num(v: str) -> Optional[float]:
    try:
        return float(v)
    except ValueError:
        return None


def parse_nvidia_smi(csv_text: str) -> list[dict]:
    gpus = []
    for line in csv_text.strip().splitlines():
        cols = [c.strip() for c in line.split(",")]
        if len(cols) < 6:
            continue
        idx, name, total, used, util, driver = cols[:6]
        gpus.append({
            "index": int(idx) if idx.isdigit() else len(gpus), "name": name,
            "memoryTotalMb": _num(total), "memoryUsedMb": _num(used), "utilizationPct": _num(util), "driverVersion": driver,
        })
    return gpus


def nvidia_smi(run: Callable[..., "subprocess.CompletedProcess[str]"] = subprocess.run) -> dict:
    exe = shutil.which("nvidia-smi")
    if not exe:
        return {"available": False, "gpus": [], "reason": "nvidia-smi not found: no NVIDIA driver on this computer."}
    try:
        r = run([exe, f"--query-gpu={QUERY}", "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=10, shell=False)
    except (subprocess.TimeoutExpired, OSError) as e:
        return {"available": False, "gpus": [], "reason": f"nvidia-smi failed: {type(e).__name__}"}
    if r.returncode != 0:
        return {"available": False, "gpus": [], "reason": (r.stderr or r.stdout).strip()[:200] or "nvidia-smi failed"}
    cuda = None
    try:
        head = run([exe], capture_output=True, text=True, timeout=10, shell=False).stdout
        if "CUDA Version:" in head:
            cuda = head.split("CUDA Version:")[1].split()[0].strip("|")
    except (subprocess.TimeoutExpired, OSError):
        pass
    return {"available": True, "gpus": parse_nvidia_smi(r.stdout), "driverCudaVersion": cuda}


def torch_info(worker_python: Optional[str]) -> dict:
    """Ask the worker's own Python whether its torch build sees CUDA (the companion itself does not need torch)."""
    if not worker_python:
        return {"checked": False, "reason": "No local worker configured."}
    code = "import json,torch;print(json.dumps({'torch':torch.__version__,'cuda':torch.version.cuda,'available':torch.cuda.is_available()}))"
    try:
        r = subprocess.run([worker_python, "-c", code], capture_output=True, text=True, timeout=60, shell=False)
    except (subprocess.TimeoutExpired, OSError) as e:
        return {"checked": False, "reason": f"Could not run the worker's Python: {type(e).__name__}"}
    if r.returncode != 0:
        return {"checked": True, "installed": False, "reason": "PyTorch is not installed in the worker environment (CPU/mock only)."}
    import json

    j = json.loads(r.stdout.strip().splitlines()[-1])
    return {"checked": True, "installed": True, "version": j["torch"], "cuda": j["cuda"], "cudaAvailable": j["available"]}


def disk_free(path: Path) -> dict:
    try:
        u = shutil.disk_usage(path)
        return {"path": str(path), "freeGb": round(u.free / 2**30, 1), "totalGb": round(u.total / 2**30, 1)}
    except OSError:
        return {"path": str(path), "freeGb": None, "totalGb": None}


def unsupported_gpu_hint() -> Optional[str]:
    if sys.platform == "darwin":
        return "macOS / Apple Silicon is not supported by the CINEINK worker yet (CUDA only)."
    return None


def doctor(worker_dir: Optional[Path], worker_python: Optional[str]) -> dict:
    py = sys.version_info[:2]
    smi = nvidia_smi()
    checks = []

    def check(id_: str, ok: Optional[bool], detail: str) -> None:
        checks.append({"id": id_, "ok": ok, "detail": detail})

    check("os", True, f"{platform.system()} {platform.release()} ({platform.machine()})")
    hint = unsupported_gpu_hint()
    if hint:
        check("gpu", False, hint)
    elif smi["available"] and smi["gpus"]:
        g = smi["gpus"][0]
        check("gpu", True, f"{len(smi['gpus'])}× {g['name']} · {round((g['memoryTotalMb'] or 0) / 1024, 1)} GB · driver {g['driverVersion']} · CUDA {smi.get('driverCudaVersion') or '?'}")
    else:
        check("gpu", False, smi.get("reason") or "No NVIDIA GPU detected.")
    check("ssh", bool(shutil.which("ssh")), "OpenSSH client found." if shutil.which("ssh") else "OpenSSH client not found (needed for Vast.ai / remote servers).")
    if worker_dir:
        tinfo = torch_info(worker_python)
        if tinfo.get("installed"):
            check("torch", bool(tinfo.get("cudaAvailable")), f"PyTorch {tinfo['version']} · CUDA {tinfo['cuda'] or 'none (CPU build)'} · GPU visible: {tinfo['cudaAvailable']}")
        else:
            check("torch", False, tinfo.get("reason", "unknown"))
        check("ffmpeg", bool(shutil.which("ffmpeg")), "FFmpeg found (MP4 export)." if shutil.which("ffmpeg") else "FFmpeg not found: MP4 export will be unavailable.")
        d = disk_free(worker_dir)
        check("disk", None if d["freeGb"] is None else d["freeGb"] >= 30, f"{d['freeGb']} GB free at {worker_dir} (models need about 18 GB).")
    else:
        tinfo = {"checked": False}
    return {
        "companionPython": f"{py[0]}.{py[1]}",
        "workerPythonSupported": MIN_PY <= py <= MAX_PY,
        "nvidia": smi,
        "torch": tinfo,
        "checks": checks,
    }
