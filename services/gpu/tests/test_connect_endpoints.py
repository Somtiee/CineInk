"""GPU Connect additions to the worker: /v1/system telemetry and /v1/assets/upload."""
import base64
import io

from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app

TOKEN = "t" * 40


def client(tmp_path):
    return TestClient(create_app(Settings(token=TOKEN, providers="mock", data_dir=tmp_path)), headers={"authorization": f"Bearer {TOKEN}"})


def data_url(fmt="PNG", size=(32, 32)):
    b = io.BytesIO()
    Image.new("RGB", size, (10, 20, 30)).save(b, format=fmt)
    return f"data:image/{fmt.lower()};base64," + base64.b64encode(b.getvalue()).decode()


def test_system_requires_auth_and_reports_only_read_values(tmp_path):
    c = client(tmp_path)
    assert TestClient(c.app).get("/v1/system").status_code == 401
    j = c.get("/v1/system").json()
    assert j["workerVersion"] == "0.2.0"
    assert j["providers"]["image"] == "mock"
    assert isinstance(j["gpus"], list)  # empty on a machine without nvidia-smi: never invented
    if not j["gpus"]:
        assert j["driverVersion"] is None
    assert set(j["weights"]) >= {"stabilityai/stable-diffusion-xl-base-1.0", "h94/IP-Adapter"}
    assert j["jobs"]["running"] == 0


def test_upload_png_and_jpeg(tmp_path):
    c = client(tmp_path)
    for fmt in ("PNG", "JPEG", "WEBP"):
        r = c.post("/v1/assets/upload", json={"dataUrl": data_url(fmt)})
        assert r.status_code == 200, r.text
        assert r.json()["url"].startswith("/assets/") and r.json()["url"].endswith(".png")
        assert c.get(r.json()["url"]).content[:4] == b"\x89PNG"


def test_upload_rejects_non_images(tmp_path):
    c = client(tmp_path)
    for bad in ["data:text/html;base64," + base64.b64encode(b"<script>").decode(), "data:image/png;base64,AAAA", "https://example.com/x.png", "",
                "data:image/svg+xml;base64," + base64.b64encode(b"<svg/>").decode()]:
        assert c.post("/v1/assets/upload", json={"dataUrl": bad}).status_code == 422, bad
    big = data_url(size=(4200, 8))
    assert c.post("/v1/assets/upload", json={"dataUrl": big}).status_code == 422


def test_crlf_env_values_are_stripped(monkeypatch, tmp_path):
    """A .env copied from a Windows checkout puts '\r' on every value; the worker must not care."""
    monkeypatch.setenv("CINEINK_SDXL_MODEL", "stabilityai/stable-diffusion-xl-base-1.0\r")
    monkeypatch.setenv("CINEINK_PROVIDERS", "mock\r")
    monkeypatch.setenv("CINEINK_BUDGET_USD", "1.0\r")
    monkeypatch.setenv("CINEINK_WORKER_TOKEN", "t" * 40 + "\r")
    s = Settings(data_dir=tmp_path)
    assert s.sdxl_model == "stabilityai/stable-diffusion-xl-base-1.0"
    assert s.providers == "mock" and s.budget_usd == 1.0 and s.token == "t" * 40
