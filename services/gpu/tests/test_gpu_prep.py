"""GPU preparation tooling: lock file, model checks, benchmark + contact sheet (mock worker only)."""
import csv
import json
import re
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app
from app.providers import mock
from app.registry import Registry

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from benchmark_consistency import run_benchmark  # noqa: E402
from check_models import check  # noqa: E402
from contact_sheet import build_sheet  # noqa: E402

TOKEN = "test-token-0123456789"


def worker(tmp_path):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path)
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


def _norm(n: str) -> str:
    return re.sub(r"[-_.]+", "-", n).lower()


def test_lock_pins_every_requirement_for_linux_with_hashes():
    lock = (ROOT / "requirements-gpu.lock.txt").read_text(encoding="utf-8")
    pins = {_norm(m.group(1)): m.group(2) for m in re.finditer(r"^([A-Za-z0-9_.-]+)==([^\s\\]+)", lock, re.M)}
    wanted = []
    for f in ("requirements.txt", "requirements-gpu.txt"):
        for line in (ROOT / f).read_text(encoding="utf-8").splitlines():
            line = line.split("#")[0].strip()
            if line and not line.startswith("-r"):
                wanted.append(_norm(re.split(r"[<>=\[ ]", line)[0]))
    missing = [w for w in wanted if w not in pins]
    assert not missing, missing
    assert "--hash=sha256:" in lock
    assert "colorama" not in pins and "win32-setctime" not in pins  # resolved for linux, not this dev box
    assert any(k.startswith("nvidia-") for k in pins)  # CUDA runtime wheels present


def test_model_manifest_and_compat_check():
    manifest = json.loads((ROOT / "models.json").read_text(encoding="utf-8"))
    assert {m["provider"] for m in manifest["models"]} >= {"diffusers", "openclip", "kokoro", "llm"}
    assert all(m["license"] and m["files"] for m in manifest["models"])
    versions = {"torch": "2.15.0", "diffusers": "0.43.0", "transformers": "5.24.1", "accelerate": "1.16.0",
                "open_clip_torch": "4.2.2", "kokoro": "0.9.4", "fastapi": "0.165.0", "pydantic": "2.14.4"}
    good = check(manifest, {"diffusers", "openclip"}, env={}, py="3.11.9", version_of=versions.get,
                 cuda=("NVIDIA RTX 4090", 24.0), free_disk_gb=100, file_exists=lambda r, f: True)
    assert all(r.ok for r in good if r.level == "error"), [r for r in good if not r.ok]

    bad = check(manifest, {"diffusers", "openclip", "kokoro", "llm"}, env={"CINEINK_SDXL_MODEL": "someone/else"}, py="3.13.0",
                version_of={**versions, "diffusers": "0.20.0"}.get, cuda=("NVIDIA T4", 15.0), free_disk_gb=10,
                file_exists=lambda r, f: f != "model.safetensors")
    failed = {r.name for r in bad if not r.ok}
    assert {"python", "package:diffusers", "vram", "disk"} <= failed
    assert "hub:Qwen/Qwen2.5-1.5B-Instruct/model.safetensors" in failed
    assert any(r.name.startswith("model:") and r.level == "warn" for r in bad)
    no_gpu = check(manifest, {"diffusers"}, env={}, py="3.11.0", version_of=versions.get, cuda=None)
    assert any(r.name == "cuda" and not r.ok for r in no_gpu)


def test_benchmark_matches_settings_and_records_everything(tmp_path):
    cfg = json.loads((ROOT / "scripts" / "benchmark.example.json").read_text(encoding="utf-8"))
    cfg["prompts"], cfg["seeds"] = cfg["prompts"][:2], [11, 22]
    cfg["settings"].update(width=256, height=256, steps=4)
    c = worker(tmp_path / "w")
    out = tmp_path / "bench"
    res = run_benchmark(cfg, c, "", TOKEN, out)

    assert res["mock"] is True and res["label"].startswith("MOCK")
    rows = res["rows"]
    assert len(rows) == 2 * 2 * 2
    for pid in ("gallery-medium", "rocks-wide"):
        for seed in (11, 22):
            b = next(r for r in rows if r["prompt_id"] == pid and r["seed"] == seed and r["condition"] == "baseline")
            r_ = next(r for r in rows if r["prompt_id"] == pid and r["seed"] == seed and r["condition"] == "reference")
            for k in ("width", "height", "steps", "guidance", "seed"):
                assert b[k] == r_[k]  # matched settings
            assert b["ip_adapter_scale"] == 0 and r_["ip_adapter_scale"] == cfg["ipAdapterScale"]
    assert all(r["ok"] and r["latency_s"] is not None and r["score"] is not None and r["score_method"] == "mock" for r in rows)
    assert (out / "images" / "anchor.png").exists() and (out / "results.csv").exists()
    assert res["summary"]["baseline"]["n"] == 4 and "proxy" in res["disclaimer"]

    # Human review drives accepted/rejected; the sheet only reads review.csv.
    review = out / "review.csv"
    lines = list(csv.reader(review.open(encoding="utf-8")))
    lines[1][3], lines[2][3], lines[2][4] = "accepted", "rejected", "coat colour drifted"
    with review.open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(lines)
    sheet, summary = build_sheet(out)
    assert Image.open(sheet).size[0] > 700
    flat = {**summary["counts"]["baseline"], **{f"r_{k}": v for k, v in summary["counts"]["reference"].items()}}
    assert sum(summary["counts"]["baseline"].values()) == 4 and ("accepted" in flat or "r_accepted" in flat)

    # Re-running never overwrites a reviewer's notes.
    run_benchmark(cfg, c, "", TOKEN, out)
    assert "coat colour drifted" in review.read_text(encoding="utf-8")


def test_benchmark_records_failures(tmp_path):
    cfg = json.loads((ROOT / "scripts" / "benchmark.example.json").read_text(encoding="utf-8"))
    cfg["prompts"], cfg["seeds"] = cfg["prompts"][:1], [1]
    cfg["settings"].update(width=256, height=256, steps=4)
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path / "w", max_jobs_per_hour=2)  # anchor + 1 render, then 429
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    res = run_benchmark(cfg, TestClient(create_app(s, reg)), "", TOKEN, tmp_path / "b")
    failed = [r for r in res["rows"] if not r["ok"]]
    assert len(failed) == 1 and "429" in failed[0]["error"]
    assert res["summary"]["reference"]["failed"] == 1
