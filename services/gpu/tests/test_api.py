import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.providers import mock
from app.providers.gpu import beats_to_screenplay
from app.registry import Registry
from app.schemas import StoryInput

FIX = Path(__file__).resolve().parents[3] / "shared" / "fixtures"
TOKEN = "test-token-0123456789"
H = {"Authorization": f"Bearer {TOKEN}"}


def fixture(name):
    return json.loads((FIX / name).read_text(encoding="utf-8"))


class FakeGpuImage(mock.MockImage):
    """Mock image provider that pretends to be GPU-backed so evidence logging is exercised."""

    name, model, gpu_backed = "fake-gpu", "fake-sdxl", True


def make(tmp_path, hourly=0.0, budget=5.0, image=None):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path, gpu_hourly_usd=hourly, budget_usd=budget)
    reg = Registry(story=mock.MockStory(), image=image or mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


def test_refuses_to_start_without_token(tmp_path):
    with pytest.raises(RuntimeError):
        create_app(Settings(token="", allow_no_auth=False, data_dir=tmp_path))


def test_health_is_public_everything_else_requires_token(tmp_path):
    c = make(tmp_path)
    assert c.get("/health").json()["ok"] is True
    assert c.get("/v1/capabilities").status_code == 401
    assert c.get("/v1/capabilities", headers={"Authorization": "Bearer wrong"}).status_code == 401
    caps = c.get("/v1/capabilities", headers=H).json()
    assert caps["service"] == "cineink-gpu" and caps["providers"]["motion"] == "unavailable"


def test_story_direct_mock(tmp_path):
    c = make(tmp_path)
    r = c.post("/v1/story/direct", json=fixture("story-input.json"), headers=H)
    assert r.status_code == 200, r.text
    sp = r.json()
    assert len(sp["scenes"]) == 4 and "timeOfDay" in sp["scenes"][0]


def test_safety_blocks(tmp_path):
    c = make(tmp_path)
    bad = {**fixture("render-request.json"), "prompt": "Batman on a rooftop"}
    r = c.post("/v1/images/render", json=bad, headers=H)
    assert r.status_code == 422 and "original" in r.json()["error"]


def test_render_consistency_voice_and_asset_serving(tmp_path):
    c = make(tmp_path)
    a = c.post("/v1/images/render", json=fixture("render-request.json"), headers=H).json()
    assert a["url"].startswith("/assets/") and a["provenance"]["source"] == "mock"
    b = c.post("/v1/images/render", json={**fixture("render-request.json"), "seed": 99}, headers=H).json()
    assert c.get(a["url"]).status_code == 401
    assert c.get(a["url"], headers=H).headers["content-type"] == "image/png"
    s = c.post("/v1/consistency/score", json={"anchorUrl": a["url"], "candidateUrls": [a["url"], b["url"]]}, headers=H).json()
    assert s["scores"][0] == pytest.approx(1.0) and s["method"] == "mock"
    v = c.post("/v1/voice/synthesize", json=fixture("voice-request.json"), headers=H).json()
    assert v["kind"] == "audio" and v["durationSec"] > 0
    # Mock jobs are never written to the GPU evidence log.
    assert c.get("/v1/evidence", headers=H).json() == []


def test_rejects_non_asset_urls(tmp_path):
    c = make(tmp_path)
    for url in ["http://169.254.169.254/latest", "/assets/../secret", "/etc/passwd"]:
        r = c.post("/v1/consistency/score", json={"anchorUrl": url, "candidateUrls": [url]}, headers=H)
        assert r.status_code == 400, url


def test_gpu_jobs_are_logged_with_cost_and_budget_enforced(tmp_path):
    c = make(tmp_path, hourly=3600.0, budget=0.000001, image=FakeGpuImage())  # $1/s → first job exceeds budget
    r1 = c.post("/v1/images/render", json=fixture("render-request.json"), headers=H)
    assert r1.status_code == 200
    assert r1.json()["provenance"]["source"] == "gpu-live"
    ev = c.get("/v1/evidence", headers=H).json()
    assert len(ev) == 1 and ev[0]["kind"] == "image" and ev[0]["estCostUsd"] > 0 and ev[0]["ok"] is True
    r2 = c.post("/v1/images/render", json=fixture("render-request.json"), headers=H)
    assert r2.status_code == 402 and r2.json()["error"] == "budget_exceeded"


def test_motion_unavailable_without_ffmpeg(tmp_path):
    c = make(tmp_path)
    assert c.post("/v1/motion/render", json=fixture("motion-request.json"), headers=H).status_code == 503


def test_llm_beats_assembly_validates():
    inp = StoryInput.model_validate(fixture("story-input.json"))
    j = {
        "synopsis": "Mira climbs a tower and finds silence.",
        "logline": "A bell-ringer finds silence.",
        "characters": [{
            "name": "Mira", "species": "human", "palette": ["#112233", "#445566"],
            "silhouette": "distinct silhouette", "accessories": ["bell rope"],
        }],
        "scenes": [{
            "title": "Tower", "location": "Bell Tower", "timeOfDay": "dusk", "mood": "quiet",
            "summary": "She climbs.", "environment": "stone tower, iron bell", "lighting": "amber dusk",
            "palette": ["#112233", "#445566"], "continuity": ["Mira carries the bell rope."],
            "panels": [{
                "shot": "wide", "camera": "push-in", "characters": ["Mira"], "action": "climbs",
                "dialogue": [{"speaker": "Mira", "text": "Silent.", "kind": "speech"}], "durationSec": 20,
            }],
        }],
    }
    sp = beats_to_screenplay(inp, j)
    p = sp.scenes[0].panels[0]
    assert p.character_ids == ["char-mira"] and p.dialogue[0].character_id == "char-mira" and p.duration_sec == 9
    # Extended structured outputs survive the round-trip.
    assert sp.scenes[0].environment and sp.scenes[0].lighting
    assert sp.scenes[0].estimated_duration_sec == 9
    # The assembly builds a locked bible with the character defined and an environment registered.
    assert sp.bible is not None and sp.bible.locked is True
    assert any(c.id == "char-mira" for c in sp.bible.characters)
    assert any(e.name.lower() == "bell tower" for e in sp.bible.environments)
    with pytest.raises(Exception):
        beats_to_screenplay(inp, {**j, "scenes": [{**j["scenes"][0], "timeOfDay": "midnight"}]})


def test_json_extractor_handles_fenced_and_leading_noise():
    from app.providers.gpu import _extract_json
    body = '{"synopsis":"x","logline":"y","characters":[],"scenes":[]}'
    # Markdown fences
    assert _extract_json(f"```json\n{body}\n```")["logline"] == "y"
    # Leading commentary before the JSON
    assert _extract_json(f"Here it is: {body}")["logline"] == "y"
    # Raw JSON
    assert _extract_json(body)["synopsis"] == "x"
    with pytest.raises(Exception):
        _extract_json("not json at all")


def test_ffmpeg_motion_renders_mp4_when_available(tmp_path):
    import shutil

    if not shutil.which("ffmpeg"):
        pytest.skip("ffmpeg not installed on this machine")
    from app.providers.ffmpeg_motion import FFmpegMotion

    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path)
    reg = Registry(story=mock.MockStory(), image=mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=FFmpegMotion())
    c = TestClient(create_app(s, reg))
    img = c.post("/v1/images/render", json=fixture("render-request.json"), headers=H).json()["url"]
    body = {"aspect": "9:16", "fps": 12, "clips": [{"imageUrl": img, "audioUrl": None, "camera": "push-in", "durationSec": 1.5}]}
    r = c.post("/v1/motion/render", json=body, headers=H)
    assert r.status_code == 200, r.text
    assert r.json()["provenance"]["source"] == "server"
