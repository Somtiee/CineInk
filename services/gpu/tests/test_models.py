"""Prompt 7: pinned revisions, lazy/LRU model loading, cancellation, VRAM + settings in evidence."""
import json
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.guards import check_deadline
from app.main import create_app
from app.modelstore import LazyProvider, ModelManager, revision_for, vram_for
from app.providers import mock
from app.registry import Registry

ROOT = Path(__file__).resolve().parents[1]
TOKEN = "test-token-0123456789"
H = {"Authorization": f"Bearer {TOKEN}"}
RENDER = json.loads((ROOT.parents[1] / "shared" / "fixtures" / "render-request.json").read_text(encoding="utf-8"))


def test_every_model_is_pinned_to_a_full_commit_sha():
    m = json.loads((ROOT / "models.json").read_text(encoding="utf-8"))
    for e in m["models"]:
        assert len(e["revision"]) == 40 and int(e["revision"], 16) >= 0, e["repo"]
    assert revision_for("stabilityai/stable-diffusion-xl-base-1.0").startswith("46216598")
    assert vram_for("diffusers") == 12 and vram_for("openclip") == 3


def test_lazy_manager_loads_on_use_and_evicts_lru_over_budget():
    built, unloaded = [], []

    class Thing:
        def __init__(self, k):
            self.k = k

        def work(self):
            return self.k

    mgr = ModelManager(budget_gb=14, on_unload=lambda: unloaded.append(1))

    def mk(key, gb):
        return LazyProvider(key, lambda: built.append(key) or Thing(key), mgr, name=key, model=f"{key}-model", vram_gb=gb)

    sdxl, clip, llm = mk("diffusers", 12), mk("openclip", 2), mk("llm", 4)
    assert sdxl.name == "diffusers" and sdxl.model == "diffusers-model" and built == []  # metadata needs no load
    assert sdxl.work() == "diffusers" and clip.work() == "openclip"
    assert set(mgr.resident) == {"diffusers", "openclip"}  # 14 GB fits
    time.sleep(0.01)
    clip.work()  # clip is now most recently used
    assert llm.work() == "llm"  # needs 4 GB: evicts the LRU (sdxl), keeps clip
    assert set(mgr.resident) == {"openclip", "llm"} and len(unloaded) == 1
    assert [x["provider"] for x in mgr.status()["loads"]] == ["diffusers", "openclip", "llm"]

    seq = ModelManager(budget_gb=100, sequential=True, on_unload=lambda: None)
    a = LazyProvider("a", lambda: Thing("a"), seq, name="a", model=None, vram_gb=1)
    b = LazyProvider("b", lambda: Thing("b"), seq, name="b", model=None, vram_gb=1)
    a.work(), b.work()
    assert list(seq.resident) == ["b"]  # sequential: one GPU model resident


class FakeGpuImage(mock.MockImage):
    name, model, gpu_backed, revision = "fake-gpu", "fake-sdxl@4621659", True, "462165984030d82259a11f4367a4eed129e94a7b"


class CancellableImage(FakeGpuImage):
    started = threading.Event()

    def render(self, req, out, ip):
        self.started.set()
        for _ in range(200):
            check_deadline()
            time.sleep(0.01)
        super().render(req, out, ip)


def make(tmp_path, image, **kw):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path, gpu_hourly_usd=0.30, **kw)
    reg = Registry(story=mock.MockStory(), image=image, consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


def test_evidence_records_settings_revision_and_vram_field(tmp_path):
    c = make(tmp_path, FakeGpuImage())
    assert c.post("/v1/images/render", json=RENDER, headers=H).status_code == 200
    e = c.get("/v1/evidence", headers=H).json()[-1]
    assert e["meta"]["seed"] == RENDER["seed"] and e["meta"]["width"] == RENDER["width"] and e["meta"]["steps"] == RENDER["steps"]
    assert e["meta"]["revision"].startswith("46216598")
    assert "vramPeakMb" in e  # null without CUDA; measured on the GPU
    assert e["estCostUsd"] > 0 or e["seconds"] == 0


def test_cancel_stops_running_job_with_409_and_is_logged(tmp_path):
    img = CancellableImage()
    c = make(tmp_path, img)
    assert c.post("/v1/jobs/cancel", headers=H).json() == {"cancelling": False, "running": 0}
    out = {}
    t = threading.Thread(target=lambda: out.setdefault("r", c.post("/v1/images/render", json=RENDER, headers=H)))
    t.start()
    assert img.started.wait(5)
    assert c.post("/v1/jobs/cancel", headers=H).json()["cancelling"] is True
    t.join(10)
    assert out["r"].status_code == 409 and out["r"].json()["error"] == "cancelled"
    last = c.get("/v1/evidence", headers=H).json()[-1]
    assert last["ok"] is False and "JobCancelled" in last["note"]


def test_next_job_after_cancel_runs_normally(tmp_path):
    c = make(tmp_path, FakeGpuImage())
    from app.guards import request_cancel

    request_cancel()  # stale cancel with nothing running
    assert c.post("/v1/images/render", json=RENDER, headers=H).status_code == 200


def test_warmup_loads_lazily_and_capabilities_report_models(tmp_path):
    mgr = ModelManager(budget_gb=20, on_unload=lambda: None)
    lazy_img = LazyProvider("diffusers", FakeGpuImage, mgr, name="fake-gpu", model="fake-sdxl", vram_gb=12)
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path, gpu_hourly_usd=0.30)
    reg = Registry(story=mock.MockStory(), image=lazy_img, consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None, manager=mgr)
    c = TestClient(create_app(s, reg))
    assert c.get("/v1/capabilities", headers=H).json()["models"]["resident"] == []
    w = c.post("/v1/admin/warmup", json={"capability": "image"}, headers=H)
    assert w.status_code == 200 and w.json()["provider"] == "fake-gpu"
    assert c.get("/v1/capabilities", headers=H).json()["models"]["resident"] == ["diffusers"]
    kinds = [e["kind"] for e in c.get("/v1/evidence", headers=H).json()]
    assert kinds == ["warmup"]  # model loading is logged separately from inference
    assert c.post("/v1/images/render", json=RENDER, headers=H).status_code == 200
    assert c.post("/v1/admin/warmup", json={"capability": "nope"}, headers=H).status_code == 422
