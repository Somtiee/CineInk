"""Connecting to a real CINEINK worker (mock providers, in-process), job proxy, isolation, limits, failures."""
import base64
import io

import httpx
from PIL import Image

from conftest import ORIGIN, WORKER_TOKEN, attach, pair

RENDER = {"prompt": "a lighthouse keeper on a cliff, ink", "negative": "", "seed": 7, "width": 512, "height": 512, "steps": 4, "guidance": 5.0, "ipAdapterImageUrl": None, "ipAdapterScale": 0.0}


def png_data_url() -> str:
    b = io.BytesIO()
    Image.new("RGB", (64, 48), (200, 120, 40)).save(b, format="PNG")
    return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()


def all_text(*responses) -> str:
    return "\n".join(r.text + str(dict(r.headers)) for r in responses)


def test_wrong_worker_token_is_auth_failure(companion):
    auth = pair(companion)
    r = attach(companion, auth, token="definitely-not-the-token-123")
    assert r.status_code == 401 and r.json()["error"] == "auth_failed"
    assert companion.get("/v1/status", headers=auth).json()["connection"] is None  # never shown as connected


def test_connect_negotiate_render_and_import(companion):
    auth = pair(companion)
    r = attach(companion, auth)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["connection"]["state"] == "connected" and j["connection"]["kind"] == "local-attach"
    feats = {f["id"]: f for f in j["features"]}
    assert feats["sdxl-illustration"]["status"] == "mock"  # honest: mock worker, no AI
    assert feats["wan22-living-panels"]["status"] == "batch_only"
    assert j["system"]["workerVersion"] == "0.2.0"

    out = companion.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
    assert out.status_code == 200, out.text
    url = out.json()["url"]
    assert url.startswith("/assets/")
    img = companion.get(f"/v1/worker{url}", headers=auth)
    assert img.status_code == 200 and img.headers["content-type"] == "image/png" and img.content[:4] == b"\x89PNG"

    hist = companion.get("/v1/history", headers=auth).json()["jobs"]
    assert hist[-1]["status"] == "ok" and hist[-1]["kind"] == "images"
    st = companion.get("/v1/status", headers=auth).json()
    assert st["session"]["completed"] == 1 and st["session"]["jobsUsed"] == 1
    assert WORKER_TOKEN not in all_text(r, out, img, st and companion.get("/v1/status", headers=auth))


def test_upload_then_ip_adapter_reference(companion):
    auth = pair(companion)
    attach(companion, auth)
    up = companion.post("/v1/worker/v1/assets/upload", json={"dataUrl": png_data_url()}, headers=auth)
    assert up.status_code == 200, up.text
    ref = up.json()["url"]
    r = companion.post("/v1/worker/v1/images/render", json={**RENDER, "ipAdapterImageUrl": ref, "ipAdapterScale": 0.6}, headers=auth)
    assert r.status_code == 200, r.text
    score = companion.post("/v1/worker/v1/consistency/score", json={"anchorUrl": ref, "candidateUrls": [r.json()["url"]]}, headers=auth)
    assert score.status_code == 200 and len(score.json()["scores"]) == 1


def test_cross_session_isolation(companion):
    a = pair(companion)
    attach(companion, a)
    url = companion.post("/v1/worker/v1/images/render", json=RENDER, headers=a).json()["url"]
    b = pair(companion)
    assert companion.get(f"/v1/worker{url}", headers=b).status_code == 404
    r = companion.post("/v1/worker/v1/images/render", json={**RENDER, "ipAdapterImageUrl": url}, headers=b)
    assert r.status_code == 403 and r.json()["error"] == "asset_not_in_session"
    assert companion.get("/v1/history", headers=b).json()["jobs"] == []


def test_only_allowlisted_worker_routes(companion):
    auth = pair(companion)
    attach(companion, auth)
    for p in ["v1/admin/disable", "v1/admin/enable", "health", "v1/../admin/disable", "v1/images/render/../../admin/disable", "http://example.com/"]:
        r = companion.post(f"/v1/worker/{p}", json={}, headers=auth)
        assert r.status_code == 404, p
    assert companion.get("/v1/worker/assets/..%2F..%2Fevidence.jsonl", headers=auth).status_code in (404, 405)


def test_session_generation_limit(companion):
    auth = pair(companion)
    attach(companion, auth)
    assert companion.post("/v1/session/limits", json={"maxJobs": 1}, headers=auth).status_code == 200
    assert companion.post("/v1/worker/v1/images/render", json=RENDER, headers=auth).status_code == 200
    r = companion.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
    assert r.status_code == 429 and r.json()["error"] == "session_limit"


def test_estimated_budget_blocks_and_says_it_is_not_a_cap(companion):
    auth = pair(companion)
    attach(companion, auth)
    st = companion.post("/v1/session/limits", json={"hourlyUsd": 100, "budgetUsd": 0.01}, headers=auth).json()
    assert "Not a provider bill" in st["estimateNote"]
    import time

    time.sleep(0.5)  # $100/h for 0.5 s ≈ $0.014 > $0.01
    r = companion.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
    assert r.status_code == 402 and r.json()["error"] == "budget_reached"
    assert "not a Vast.ai cap" in r.json()["detail"]


def test_limits_validation(companion):
    auth = pair(companion)
    assert companion.post("/v1/session/limits", json={"maxJobs": 0}, headers=auth).status_code == 400
    assert companion.post("/v1/session/limits", json={"hourlyUsd": "lots"}, headers=auth).status_code == 400


def test_cancel_and_disconnect(companion):
    auth = pair(companion)
    attach(companion, auth)
    c = companion.post("/v1/jobs/cancel", json={}, headers=auth)
    assert c.status_code == 200 and c.json()["running"] == 0
    d = companion.post("/v1/disconnect", json={}, headers=auth)
    assert d.json()["disconnected"] is True
    r = companion.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
    assert r.status_code == 409 and r.json()["error"] == "not_connected"


def test_safety_filter_still_applies_through_connect(companion):
    auth = pair(companion)
    attach(companion, auth)
    r = companion.post("/v1/worker/v1/images/render", json={**RENDER, "prompt": "explicit nude sexual scene"}, headers=auth)
    assert r.status_code == 422
    assert companion.get("/v1/history", headers=auth).json()["jobs"][-1]["status"] == "failed"


class Flaky(httpx.AsyncBaseTransport):
    """Delegates to the real worker, then fails job calls the way a dropped tunnel or hung GPU would."""

    def __init__(self, inner, exc):
        self.inner, self.exc, self.armed = inner, exc, False

    async def handle_async_request(self, request):
        if self.armed and request.url.path.startswith("/v1/images"):
            raise self.exc("boom", request=request)
        return await self.inner.handle_async_request(request)


def test_disconnection_during_generation(make_companion, worker_app):
    t = Flaky(httpx.ASGITransport(app=worker_app), httpx.ReadError)
    with make_companion(transport=t) as c:
        auth = pair(c)
        attach(c, auth)
        t.armed = True
        r = c.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
        assert r.status_code == 502 and r.json()["error"] == "connection_interrupted"
        st = c.get("/v1/status", headers=auth).json()
        assert st["connection"]["state"] == "interrupted"
        assert st["session"]["failed"] == 1
        r2 = c.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
        assert r2.status_code == 409 and r2.json()["error"] == "connection_interrupted"


def test_job_timeout_recorded(make_companion, worker_app):
    t = Flaky(httpx.ASGITransport(app=worker_app), httpx.ReadTimeout)
    with make_companion(transport=t) as c:
        auth = pair(c)
        attach(c, auth)
        t.armed = True
        r = c.post("/v1/worker/v1/images/render", json=RENDER, headers=auth)
        assert r.status_code == 504 and r.json()["error"] == "timeout"
        assert c.get("/v1/history", headers=auth).json()["jobs"][-1]["status"] == "timeout"


def test_missing_worker(make_companion):
    class Refuse(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            raise httpx.ConnectError("refused", request=request)

    with make_companion(transport=Refuse()) as c:
        auth = pair(c)
        r = attach(c, auth)
        assert r.status_code == 502 and r.json()["error"] == "worker_missing"


def test_not_a_cineink_worker(make_companion):
    class Other(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            return httpx.Response(200, json={"status": "ok"})

    with make_companion(transport=Other()) as c:
        auth = pair(c)
        r = attach(c, auth)
        assert r.status_code == 502 and r.json()["error"] == "worker_missing"


def test_second_connection_refused(companion):
    auth = pair(companion)
    assert attach(companion, auth).status_code == 200
    r = attach(companion, auth)
    assert r.status_code == 409 and r.json()["error"] == "already_connected"


def test_managed_worker_needs_configured_folder(companion):
    auth = pair(companion)
    r = companion.post("/v1/connect/local", json={"mode": "managed"}, headers=auth)
    assert r.status_code == 409 and r.json()["error"] == "worker_missing"
    r = companion.post("/v1/connect/local", json={"mode": "managed", "workerDir": "C:/Windows"}, headers=auth)
    assert r.status_code == 409  # the browser cannot choose what to execute


def test_origin_header_present_on_errors_only_for_allowed(companion):
    r = companion.get("/v1/status")
    assert r.headers["access-control-allow-origin"] == ORIGIN
