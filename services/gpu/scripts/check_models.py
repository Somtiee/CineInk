"""Model + environment compatibility check for the CINEINK worker.

    python scripts/check_models.py                      # offline: manifest, packages, CUDA, disk
    python scripts/check_models.py --remote             # + confirm each file exists on the Hugging Face Hub (free, no token)
    python scripts/check_models.py --providers diffusers,openclip --json

Run it on the Vast instance BEFORE starting the worker, so a version or VRAM problem
is found in seconds instead of after a paid model download. It never downloads model
weights, rents, starts or pays for anything. Exit code 1 when any check fails.
"""
from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import sys
from dataclasses import asdict, dataclass
from importlib import metadata
from pathlib import Path
from typing import Callable, Optional

ROOT = Path(__file__).resolve().parents[1]


@dataclass
class Result:
    name: str
    ok: bool
    detail: str
    level: str = "error"  # error | warn | info


def _ver(v: str) -> tuple[int, ...]:
    out = []
    for part in v.split("+")[0].split("."):
        digits = "".join(ch for ch in part if ch.isdigit())
        if not digits:
            break
        out.append(int(digits))
    return tuple(out)


def installed(pkg: str) -> Optional[str]:
    try:
        return metadata.version(pkg)
    except metadata.PackageNotFoundError:
        return None


def check(manifest: dict, providers: set[str], *, env: dict[str, str], py: str, version_of: Callable[[str], Optional[str]] = installed,
          cuda: Optional[tuple[str, float]] = None, free_disk_gb: Optional[float] = None,
          file_exists: Optional[Callable[[str, str], bool]] = None) -> list[Result]:
    """Pure check (all I/O injected) so it is unit-testable without a GPU."""
    res: list[Result] = []
    lo, hi = manifest["python"]["min"], manifest["python"]["max"]
    pv = _ver(py)[:2]
    res.append(Result("python", _ver(lo) <= pv <= _ver(hi), f"{py} (supported {lo}–{hi})"))

    models = [m for m in manifest["models"] if m["provider"] in providers]
    needed: dict[str, str] = {}
    for m in models:
        for pkg, v in m.get("needs", {}).items():
            needed[pkg] = max(needed.get(pkg, "0"), v, key=_ver)
    for pkg in ("fastapi", "pydantic"):
        needed[pkg] = manifest["packages"][pkg]
    for pkg, minimum in sorted(needed.items()):
        have = version_of(pkg)
        ok = have is not None and _ver(have) >= _ver(minimum)
        res.append(Result(f"package:{pkg}", ok, f"installed {have or 'missing'}, needs >= {minimum}"))

    for m in models:
        var = m.get("env")
        if var and env.get(var) and env[var] != m["repo"]:
            res.append(Result(f"model:{m['repo']}", False, f"{var}={env[var]} differs from the tested repo; run the benchmark again before use", "warn"))

    if providers & {"diffusers", "openclip", "kokoro", "llm"}:
        vram = sum(m["vramGb"] for m in models)
        if cuda is None:
            res.append(Result("cuda", False, "CUDA not available — GPU providers cannot start"))
        else:
            name, total = cuda
            res.append(Result("cuda", True, f"{name}, {total:.1f} GB", "info"))
            res.append(Result("vram", total >= vram, f"needs ~{vram} GB for {', '.join(sorted(providers))}; has {total:.1f} GB"))

    size = sum(m["sizeGb"] for m in models)
    if free_disk_gb is not None:
        res.append(Result("disk", free_disk_gb >= size * 1.3, f"needs ~{size:.1f} GB (+30% headroom); {free_disk_gb:.1f} GB free"))

    if file_exists is not None:
        for m in models:
            for f in m["files"]:
                ok = file_exists(m["repo"], f)
                res.append(Result(f"hub:{m['repo']}/{f}", ok, "present" if ok else "NOT FOUND on the Hub — update models.json"))

    for tool in ("ffmpeg",):
        res.append(Result(f"tool:{tool}", bool(shutil.which(tool)), "found" if shutil.which(tool) else "missing (motion disabled)", "warn"))
    return res


def _cuda() -> Optional[tuple[str, float]]:
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            p = torch.cuda.get_device_properties(0)
            return p.name, p.total_memory / 1024**3
    except Exception:  # noqa: BLE001
        pass
    return None


def _hub_exists(repo: str, filename: str) -> bool:
    from huggingface_hub import file_exists  # type: ignore

    return bool(file_exists(repo, filename))


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--manifest", default=str(ROOT / "models.json"))
    ap.add_argument("--providers", default=os.environ.get("CINEINK_PROVIDERS", "diffusers,openclip,kokoro,llm"))
    ap.add_argument("--remote", action="store_true", help="check each file exists on the Hugging Face Hub")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)

    manifest = json.loads(Path(a.manifest).read_text(encoding="utf-8"))
    providers = {p.strip() for p in a.providers.split(",") if p.strip()} - {"mock", "ffmpeg"}
    data_dir = Path(os.environ.get("CINEINK_DATA_DIR", ".")).resolve()
    hf_home = Path(os.environ.get("HF_HOME", Path.home() / ".cache" / "huggingface"))
    probe = hf_home if hf_home.exists() else data_dir if data_dir.exists() else Path.cwd()
    results = check(manifest, providers, env=dict(os.environ), py=platform.python_version(), cuda=_cuda(),
                    free_disk_gb=shutil.disk_usage(probe).free / 1024**3, file_exists=_hub_exists if a.remote else None)
    failed = [r for r in results if not r.ok and r.level == "error"]
    if a.json:
        print(json.dumps({"ok": not failed, "providers": sorted(providers), "results": [asdict(r) for r in results]}, indent=2))
    else:
        for r in results:
            mark = "OK  " if r.ok else ("WARN" if r.level != "error" else "FAIL")
            print(f"[{mark}] {r.name}: {r.detail}")
        print("\nAll required checks passed." if not failed else f"\n{len(failed)} check(s) failed.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
