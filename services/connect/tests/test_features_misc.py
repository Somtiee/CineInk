"""Capability negotiation, hardware parsing, redaction, process lifecycle."""
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest

from cineink_connect.features import FEATURES, PROVIDER_VRAM_GB, negotiate
from cineink_connect.hardware import parse_nvidia_smi
from cineink_connect.security import Redactor
from conftest import GPU, ORIGIN, ROOT

REAL = {"story": "llm", "image": "diffusers", "consistency": "openclip", "voice": "kokoro", "motion": "ffmpeg"}


def sysinfo(gb, cuda=True, weights=None):
    return {"gpus": [{"name": "Test GPU", "memoryTotalMb": gb * 1024}], "cudaAvailable": cuda, "weights": weights or {}}


def by_id(feats):
    return {f["id"]: f for f in feats}


def test_vram_requirements_match_models_manifest():
    manifest = json.loads((GPU / "models.json").read_text())
    for prov, gb in PROVIDER_VRAM_GB.items():
        assert gb == sum(m["vramGb"] for m in manifest["models"] if m["provider"] == prov), prov


def test_24gb_gpu_runs_everything_but_batch_is_labelled():
    f = by_id(negotiate(REAL, sysinfo(24)))
    assert all(f[k]["status"] == "ready" for k in ["sdxl-illustration", "ip-adapter", "character-dna", "openclip-consistency", "kokoro-voice", "story-llm", "motion-mp4"])
    assert f["wan22-living-panels"]["status"] == "batch_only" and f["wan22-living-panels"]["hardwareOk"] is True


def test_8gb_gpu_cannot_run_sdxl_but_can_score_and_speak():
    f = by_id(negotiate(REAL, sysinfo(8)))
    assert f["sdxl-illustration"]["status"] == "insufficient_vram" and not f["sdxl-illustration"]["available"]
    assert "12 GB" in f["sdxl-illustration"]["reason"] and "8 GB" in f["sdxl-illustration"]["reason"]
    assert f["openclip-consistency"]["status"] == "ready"
    assert f["kokoro-voice"]["status"] == "ready"
    assert f["wan22-living-panels"]["hardwareOk"] is False


def test_16gb_sdxl_yes_wan_no():
    f = by_id(negotiate(REAL, sysinfo(16)))
    assert f["sdxl-illustration"]["status"] == "ready"
    assert f["wan22-living-panels"]["hardwareOk"] is False


def test_no_cuda_and_mock_and_not_enabled():
    f = by_id(negotiate(REAL, sysinfo(24, cuda=False)))
    assert f["sdxl-illustration"]["status"] == "no_cuda"
    f = by_id(negotiate({"image": "mock", "consistency": "mock", "voice": "mock", "story": "mock", "motion": "unavailable"}, {"gpus": [], "cudaAvailable": False}))
    assert f["sdxl-illustration"]["status"] == "mock" and "no AI model runs" in f["sdxl-illustration"]["reason"]
    assert f["motion-mp4"]["status"] == "unavailable"


def test_missing_weights_warn():
    f = by_id(negotiate(REAL, sysinfo(24, weights={"stabilityai/stable-diffusion-xl-base-1.0": False})))
    assert f["sdxl-illustration"]["status"] == "ready" and "first job downloads" in f["sdxl-illustration"]["warnings"][0]


def test_every_feature_has_explanation():
    assert len({f["id"] for f in FEATURES}) == len(FEATURES)
    assert all(f["summary"] for f in FEATURES)


def test_nvidia_smi_parse():
    g = parse_nvidia_smi("0, NVIDIA GeForce RTX 3090, 24576, 1033, 7, 560.35.03\n1, NVIDIA A100-SXM4-80GB, 81920, [N/A], 0, 560.35.03\n")
    assert g[0]["name"] == "NVIDIA GeForce RTX 3090" and g[0]["memoryTotalMb"] == 24576 and g[0]["utilizationPct"] == 7
    assert g[1]["memoryUsedMb"] is None


def test_redactor():
    r = Redactor()
    r.add("s3cr3t-worker-token-value")
    s = r("Authorization: Bearer abc.def-ghi token=hunter2hunter s3cr3t-worker-token-value -----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----")
    assert "abc.def" not in s and "hunter2" not in s and "s3cr3t" not in s and "AAAA" not in s


def _free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait(url, headers=None, tries=80):
    for _ in range(tries):
        try:
            return httpx.get(url, headers=headers, timeout=1)
        except httpx.HTTPError:
            time.sleep(0.25)
    raise AssertionError(f"no answer from {url}")


def test_companion_process_start_and_stop():
    port = _free_port()
    p = subprocess.Popen([sys.executable, "-m", "cineink_connect", "--no-browser", "--port", str(port), "--worker-providers", "mock"], cwd=ROOT,
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        r = _wait(f"http://127.0.0.1:{port}/health", {"origin": ORIGIN})
        assert r.json()["service"] == "cineink-connect"
    finally:
        p.terminate()
        out, _ = p.communicate(timeout=15)
    assert "Pairing code:" in out and "loopback only" in out
    with pytest.raises(httpx.HTTPError):
        httpx.get(f"http://127.0.0.1:{port}/health", timeout=1)


def _worker_python():
    for c in (GPU / ".venv" / "Scripts" / "python.exe", GPU / ".venv" / "bin" / "python"):
        if c.is_file():
            return str(c)
    return sys.executable


@pytest.mark.skipif(os.environ.get("CINEINK_SKIP_SLOW") == "1", reason="slow")
def test_managed_local_worker_real_processes(tmp_path):
    """Real companion process + real managed worker process (mock providers): pair, connect, render, import, disconnect."""
    port = _free_port()
    env = {**os.environ, "CINEINK_CONNECT_HOME": str(tmp_path), "CINEINK_DATA_DIR": str(tmp_path / "data")}
    p = subprocess.Popen([sys.executable, "-u", "-m", "cineink_connect", "--no-browser", "--port", str(port), "--worker-dir", str(GPU), "--worker-python", _worker_python(),
                          "--worker-providers", "mock"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        code = None
        for line in p.stdout:
            if "Pairing code:" in line:
                code = line.split("Pairing code:")[1].split()[0]
                break
        base = f"http://127.0.0.1:{port}"
        _wait(f"{base}/health", {"origin": ORIGIN})
        tok = httpx.post(f"{base}/v1/pair", json={"code": code}, headers={"origin": ORIGIN}).json()["token"]
        h = {"origin": ORIGIN, "authorization": f"Bearer {tok}"}
        r = httpx.post(f"{base}/v1/connect/local", json={"mode": "managed"}, headers=h, timeout=150)
        assert r.status_code == 200, r.text
        assert r.json()["connection"]["state"] == "connected"
        out = httpx.post(f"{base}/v1/worker/v1/images/render", json={"prompt": "ink lighthouse", "negative": "", "seed": 3, "width": 256, "height": 256, "steps": 2, "guidance": 4, "ipAdapterImageUrl": None, "ipAdapterScale": 0}, headers=h, timeout=60)
        assert out.status_code == 200, out.text
        img = httpx.get(f"{base}/v1/worker{out.json()['url']}", headers=h)
        assert img.content[:4] == b"\x89PNG"
        tel = httpx.get(f"{base}/v1/telemetry", headers=h, timeout=30).json()
        assert tel["system"]["workerVersion"] == "0.2.0"
        d = httpx.post(f"{base}/v1/disconnect", json={}, headers=h, timeout=30).json()
        assert d["disconnected"] is True and d["billingNote"] is None
    finally:
        p.terminate()
        p.communicate(timeout=20)



def _worker_processes() -> int:
    """Managed workers started by a companion carry CINEINK_PARENT_PID; count uvicorn workers on random ports."""
    if sys.platform == "win32":
        cmd = ["powershell", "-NoProfile", "-Command",
               "@(Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -match 'uvicorn app.main:app --host 127.0.0.1' }).Count"]
    else:
        cmd = ["sh", "-c", "pgrep -fc 'uvicorn app.main:app --host 127.0.0.1' || true"]
    out = subprocess.run(cmd, capture_output=True, text=True).stdout.strip()
    return int(out or 0)


@pytest.mark.skipif(os.environ.get("CINEINK_SKIP_SLOW") == "1", reason="slow")
def test_managed_worker_exits_when_companion_is_killed(tmp_path):
    """Hard-kill the companion (no graceful shutdown): its managed worker must not stay behind holding the GPU."""
    before = _worker_processes()
    port = _free_port()
    env = {**os.environ, "CINEINK_CONNECT_HOME": str(tmp_path), "CINEINK_DATA_DIR": str(tmp_path / "data")}
    p = subprocess.Popen([sys.executable, "-u", "-m", "cineink_connect", "--no-browser", "--port", str(port), "--worker-dir", str(GPU), "--worker-python", _worker_python(),
                          "--worker-providers", "mock"], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    code = next(line.split("Pairing code:")[1].split()[0] for line in p.stdout if "Pairing code:" in line)
    base = f"http://127.0.0.1:{port}"
    _wait(f"{base}/health", {"origin": ORIGIN})
    tok = httpx.post(f"{base}/v1/pair", json={"code": code}, headers={"origin": ORIGIN}).json()["token"]
    h = {"origin": ORIGIN, "authorization": f"Bearer {tok}"}
    assert httpx.post(f"{base}/v1/connect/local", json={"mode": "managed"}, headers=h, timeout=150).status_code == 200
    assert _worker_processes() > before
    p.kill()
    p.communicate(timeout=10)
    deadline = time.time() + 20  # the watchdog polls every 3 s
    while time.time() < deadline and _worker_processes() > before:
        time.sleep(1)
    assert _worker_processes() <= before, "managed worker outlived the companion"
