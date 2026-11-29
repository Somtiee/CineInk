"""Server-side controls: emergency stop, hourly limit, concurrency, timeouts, region crops."""
import threading
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.guards import Busy, JobGate, JobTimeout, RateLimited, check_deadline
from app.main import create_app
from app.providers import mock
from app.providers.base import crop_box
from app.registry import Registry
from app.schemas import Box

TOKEN = "test-token-0123456789"
H = {"Authorization": f"Bearer {TOKEN}"}
RENDER = {"prompt": "graphic novel illustration, an original lighthouse keeper at dusk", "seed": 7, "width": 512, "height": 512, "steps": 4, "guidance": 6.5, "negative": "text, watermark", "ipAdapterImageUrl": None, "ipAdapterScale": 0}


def make(tmp_path, image=None, **kw):
    s = Settings(token=TOKEN, providers="mock", data_dir=tmp_path, **kw)
    reg = Registry(story=mock.MockStory(), image=image or mock.MockImage(), consistency=mock.MockConsistency(), voice=mock.MockVoice(), motion=None)
    return TestClient(create_app(s, reg))


class SlowImage(mock.MockImage):
    """Cooperative provider: checks the deadline like the SDXL step callback does."""

    def render(self, req, out, ip):
        for _ in range(50):
            check_deadline()
            time.sleep(0.02)
        super().render(req, out, ip)


def test_emergency_stop_blocks_jobs_and_can_be_lifted(tmp_path):
    c = make(tmp_path)
    assert c.post("/v1/admin/disable", json={"reason": "drill"}).status_code == 401  # admin needs the token
    r = c.post("/v1/admin/disable", json={"reason": "drill"}, headers=H)
    assert r.status_code == 200 and r.json()["disabled"] is True
    assert (tmp_path / "DISABLED").exists()
    blocked = c.post("/v1/images/render", json=RENDER, headers=H)
    assert blocked.status_code == 503 and blocked.json()["error"] == "disabled"
    cap = c.get("/v1/capabilities", headers=H).json()
    assert cap["disabled"] is True and cap["disabledReason"] == "drill"
    assert c.get("/health").status_code == 200  # health stays up for the operator
    assert c.post("/v1/admin/enable", headers=H).json()["disabled"] is False
    assert c.post("/v1/images/render", json=RENDER, headers=H).status_code == 200


def test_env_kill_switch_cannot_be_lifted_over_api(tmp_path):
    c = make(tmp_path, disabled=True)
    assert c.post("/v1/images/render", json=RENDER, headers=H).status_code == 503
    assert c.post("/v1/admin/enable", headers=H).status_code == 409
    assert c.get("/v1/capabilities", headers=H).json()["disabled"] is True


def test_hourly_job_limit_returns_429(tmp_path):
    c = make(tmp_path, max_jobs_per_hour=2)
    assert [c.post("/v1/images/render", json=RENDER, headers=H).status_code for _ in range(3)] == [200, 200, 429]
    cap = c.get("/v1/capabilities", headers=H).json()
    assert cap["limits"]["jobsLastHour"] == 2 and cap["limits"]["maxJobsPerHour"] == 2


def test_timeout_aborts_cooperative_provider_with_504(tmp_path):
    c = make(tmp_path, image=SlowImage(), job_timeout_s=0.2)
    r = c.post("/v1/images/render", json=RENDER, headers=H)
    assert r.status_code == 504 and r.json()["error"] == "timeout"


def test_gate_window_and_concurrency():
    now = [0.0]
    g = JobGate(max_per_hour=2, max_concurrent=1, queue_wait_s=0.05, timeout_s=10, clock=lambda: now[0])
    with g.slot():
        assert g.running == 1
        errs = []

        def other():
            try:
                with g.slot():
                    pass
            except Busy as e:
                errs.append(e)

        t = threading.Thread(target=other)
        t.start()
        t.join()
        assert errs, "second concurrent job must be refused after the queue wait"
    with g.slot():
        pass
    with pytest.raises(RateLimited):
        with g.slot():
            pass
    now[0] += 3601  # window slides
    with g.slot():
        pass


def test_deadline_check_raises_after_timeout():
    g = JobGate(max_per_hour=5, max_concurrent=1, queue_wait_s=0.1, timeout_s=0.01)
    with pytest.raises(JobTimeout):
        with g.slot():
            time.sleep(0.03)
            check_deadline()
    check_deadline()  # outside a job: no deadline, no error


def test_crop_box_and_region_scores(tmp_path):
    img = Image.new("RGB", (200, 100), (0, 0, 255))
    img.paste((255, 0, 0), (0, 0, 100, 100))  # left half red, right half blue
    assert crop_box(img, Box(x=0.5, y=0, w=0.5, h=1)).size == (100, 100)
    assert crop_box(img, None) is img
    p = tmp_path / "two.png"
    img.save(p)
    left, right = Box(x=0, y=0, w=0.5, h=1), Box(x=0.5, y=0, w=0.5, h=1)
    m = mock.MockConsistency()
    same, diff = m.score(p, [p, p], left, [left, right])
    assert same == pytest.approx(1.0) and diff < 0.1


def test_consistency_route_passes_boxes_and_validates_length(tmp_path):
    c = make(tmp_path)
    a = c.post("/v1/images/render", json=RENDER, headers=H).json()
    ok = c.post("/v1/consistency/score", json={"anchorUrl": a["url"], "candidateUrls": [a["url"]],
                                                 "anchorBox": {"x": 0, "y": 0, "w": 0.5, "h": 0.5},
                                                 "candidateBoxes": [{"x": 0, "y": 0, "w": 0.5, "h": 0.5}]}, headers=H)
    assert ok.status_code == 200 and ok.json()["scores"] == [pytest.approx(1.0)]
    bad = c.post("/v1/consistency/score", json={"anchorUrl": a["url"], "candidateUrls": [a["url"]], "candidateBoxes": []}, headers=H)
    assert bad.status_code == 422
