"""Prompt 5: SDXL request mapping, sizes, samplers, prompt-2 safety and plan replay.
All run on CPU with the mock image provider; diffusers is not imported."""
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import mock
from app.providers.gpu import DEFAULT_SAMPLER, SAMPLERS, sdxl_call_kwargs
from app.registry import Registry
from app.schemas import RenderPlan, RenderRequest

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT.parents[1] / "shared" / "fixtures"
TOKEN = "test-token-0123456789"
H = {"Authorization": f"Bearer {TOKEN}"}


def fixture(name):
    return json.loads((FIX / name).read_text(encoding="utf-8"))


def client(tmp_path):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path)
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


def test_every_contract_sampler_maps_to_a_diffusers_scheduler():
    assert set(SAMPLERS) == {"dpmpp_2m_karras", "euler_a", "ddim"}
    assert DEFAULT_SAMPLER in SAMPLERS
    cls, overrides = SAMPLERS["dpmpp_2m_karras"]
    assert cls == "DPMSolverMultistepScheduler" and overrides["use_karras_sigmas"] is True


def test_prompt2_and_negative2_reach_the_second_text_encoder():
    req = RenderRequest.model_validate(fixture("render-request-sdxl.json"))
    kw = sdxl_call_kwargs(req)
    assert kw["prompt"] == req.prompt and kw["prompt_2"] == req.prompt2
    assert kw["negative_prompt_2"] == req.negative2
    assert (kw["width"], kw["height"]) == (1344, 768)
    legacy = RenderRequest.model_validate(fixture("render-request.json"))
    assert "prompt_2" not in sdxl_call_kwargs(legacy)  # older clients: SDXL reuses prompt for both encoders


@pytest.mark.parametrize("w,h,ok", [(1344, 768, True), (768, 1344, True), (1536, 640, True), (1600, 768, False), (1000, 768, False), (200, 768, False)])
def test_sizes_are_sdxl_buckets(w, h, ok):
    raw = {**fixture("render-request-sdxl.json"), "width": w, "height": h}
    if ok:
        RenderRequest.model_validate(raw)
    else:
        with pytest.raises(Exception):
            RenderRequest.model_validate(raw)


def test_worker_renders_extended_requests_with_mock(tmp_path):
    c = client(tmp_path)
    body = {**fixture("render-request-sdxl.json"), "ipAdapterImageUrl": None, "ipAdapterScale": 0}
    r = c.post("/v1/images/render", json=body, headers=H)
    assert r.status_code == 200, r.text
    assert (r.json()["width"], r.json()["height"]) == (1344, 768)


def test_safety_also_checks_prompt2(tmp_path):
    c = client(tmp_path)
    body = {**fixture("render-request-sdxl.json"), "ipAdapterImageUrl": None, "ipAdapterScale": 0, "prompt2": "in the style of Batman comics"}
    r = c.post("/v1/images/render", json=body, headers=H)
    assert r.status_code == 422


def test_render_plan_replays_and_labels_outputs_as_cached(tmp_path):
    sys.path.insert(0, str(ROOT / "scripts"))
    from render_plan import run_plan  # noqa: E402

    c = client(tmp_path / "worker")
    plan = RenderPlan.model_validate(fixture("render-plan.json"))
    res = run_plan(plan, c, "", TOKEN, tmp_path / "out")
    assert res["failures"] == []
    key = plan.items[0].target.panel_id
    entry = res["assets"][key]
    assert entry["url"].startswith("/demo/") and (tmp_path / "out" / entry["url"].removeprefix("/demo/")).stat().st_size > 0
    assert entry["settings"]["seed"] == plan.items[0].request.seed
    assert json.loads((tmp_path / "out" / "manifest.json").read_text())["compilerVersion"] == "cineink-compiler/1.0"
