import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
GPU = ROOT.parent / "gpu"
sys.path[:0] = [str(ROOT), str(GPU)]

from app.config import Settings  # noqa: E402  (the real CINEINK worker, mock providers)
from app.main import create_app as create_worker  # noqa: E402
from cineink_connect.app import Config, create_app  # noqa: E402

ORIGIN = "https://cineink.vercel.app"
WORKER_TOKEN = "worker-token-for-tests-0123456789abcdef"
PORT = 7865


@pytest.fixture
def worker_app(tmp_path):
    return create_worker(Settings(token=WORKER_TOKEN, providers="mock", data_dir=tmp_path / "worker"))


@pytest.fixture
def codes():
    return []


@pytest.fixture
def make_companion(tmp_path, worker_app, codes):
    def make(transport=None, **cfg):
        c = Config(port=PORT, origins=frozenset({ORIGIN, "http://localhost:3000"}), home=tmp_path / "home", ssh_dir=tmp_path / "ssh", **cfg)
        t = transport if transport is not None else httpx.ASGITransport(app=worker_app)
        app = create_app(c, transport=t, announce=codes.append)
        return TestClient(app, base_url=f"http://127.0.0.1:{PORT}", headers={"origin": ORIGIN})

    return make


@pytest.fixture
def companion(make_companion):
    with make_companion() as c:
        yield c


def pair(client, origin=ORIGIN):
    code = client.app.state.pairing.current_code
    r = client.post("/v1/pair", json={"code": code}, headers={"origin": origin})
    assert r.status_code == 200, r.text
    return {"authorization": f"Bearer {r.json()['token']}", "origin": origin}


def attach(client, auth, token=WORKER_TOKEN):
    return client.post("/v1/connect/local", json={"mode": "attach", "port": 8000, "workerToken": token}, headers=auth)
