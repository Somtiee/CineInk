"""CINEINK Connect HTTP API (loopback only). See docs/GPU_CONNECT.md for the flow and
docs/GPU_CONNECT_SECURITY.md for the threat model.

Unauthenticated: GET /health (companion presence only), POST /v1/pair (needs the terminal code).
Everything else needs `Authorization: Bearer <session token>` from the same Origin that paired.
The worker token never leaves this process: the browser talks to the companion, the companion
talks to a worker on 127.0.0.1 (a managed local worker, an attached one, or an SSH forward).
"""
from __future__ import annotations

import asyncio
import os
import re
import secrets
import subprocess
import sys
import threading
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

import httpx
from fastapi import Depends, FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from . import __version__
from .features import negotiate
from .hardware import doctor
from .security import AuthError, JobRecord, PairingManager, Redactor, Session, host_ok, validate_origin
from .sshtunnel import (
    KnownHosts, SSHError, Tunnel, build_tunnel_args, find_binary, free_local_port, scan_host_keys,
    validate_host, validate_identity, validate_port, validate_user,
)

JOB_PATHS = re.compile(r"^v1/(story/direct|images/render|consistency/score|voice/synthesize|motion/render|assets/upload)$")
ASSET_NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}\.(png|jpg|wav|mp4)$")
ASSET_REF = re.compile(r"^/assets/([A-Za-z0-9_.-]+)$")
_TOKEN = re.compile(r"^[\x21-\x7e]{16,256}$")
MAX_BODY = 16_000_000
JOB_TIMEOUT_S = 300.0
BILLING_NOTE = ("Disconnecting CineInk does not stop or destroy your rented GPU. It keeps billing until you stop or destroy it "
                "in the Vast.ai console, and a stopped instance can still bill for storage.")


class ConnectError(Exception):
    def __init__(self, code: str, detail: str, status: int = 400):
        super().__init__(detail)
        self.code, self.detail, self.status = code, detail, status


@dataclass
class Config:
    port: int = 7865
    origins: frozenset[str] = frozenset()
    worker_dir: Optional[Path] = None
    worker_python: Optional[str] = None
    worker_providers: str = "diffusers,openclip,kokoro,llm"
    home: Path = field(default_factory=lambda: Path(os.environ.get("CINEINK_CONNECT_HOME", Path.home() / ".cineink-connect")))
    ssh_dir: Path = field(default_factory=lambda: Path.home() / ".ssh")


@dataclass
class Connection:
    kind: str  # local-managed | local-attach | vast | custom
    label: str
    worker_port: int
    worker_token: str
    started_at: float = field(default_factory=time.time)
    tunnel: Optional[Tunnel] = None
    process: Optional[subprocess.Popen] = None
    state: str = "verifying"  # verifying | connected | interrupted
    verified_at: Optional[float] = None
    capabilities: Optional[dict] = None
    system: Optional[dict] = None
    last_activity: float = field(default_factory=time.time)
    error: Optional[dict] = None
    host: Optional[str] = None

    def alive(self) -> bool:
        if self.tunnel is not None and not self.tunnel.alive:
            return False
        if self.process is not None and self.process.poll() is not None:
            return False
        return True

    def close(self) -> None:
        if self.tunnel is not None:
            self.tunnel.close()
        if self.process is not None and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.process.kill()

    def summary(self) -> dict:
        return {"kind": self.kind, "label": self.label, "state": self.state, "host": self.host,
                "startedAt": _iso(self.started_at), "verifiedAt": _iso(self.verified_at) if self.verified_at else None,
                "durationS": round(time.time() - self.started_at), "idleS": round(time.time() - self.last_activity), "error": self.error}


def _iso(t: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t))


def _err(code: str, detail: str, status: int) -> JSONResponse:
    return JSONResponse({"error": code, "detail": detail}, status_code=status)


def create_app(cfg: Config, *, transport: Optional[httpx.AsyncBaseTransport] = None, announce: Callable[[str], None] = print,
               popen: Callable[..., subprocess.Popen] = subprocess.Popen) -> FastAPI:
    redact = Redactor()
    pairing = PairingManager(announce=announce)
    known = KnownHosts(cfg.home / "known_hosts")
    lock = threading.Lock()
    state: dict[str, Optional[Connection]] = {"conn": None}

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        yield
        c = state["conn"]
        if c:
            c.close()

    app = FastAPI(title="CINEINK Connect", version=__version__, docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)

    # ------------------------------------------------------------ browser boundary
    @app.middleware("http")
    async def boundary(request: Request, call_next):
        if not host_ok(request.headers.get("host"), cfg.port):
            return _err("bad_host", "Requests must address 127.0.0.1 or localhost on the companion's port.", 421)
        origin = request.headers.get("origin")
        if origin is not None and origin not in cfg.origins:
            return _err("origin_not_allowed", "This site is not allowed to use CINEINK Connect.", 403)
        if request.method == "OPTIONS":
            if origin is None:
                return _err("bad_preflight", "Preflight without Origin.", 400)
            h = {"access-control-allow-origin": origin, "access-control-allow-methods": "GET, POST, DELETE",
                 "access-control-allow-headers": "authorization, content-type", "access-control-max-age": "600", "vary": "Origin"}
            if request.headers.get("access-control-request-private-network") == "true":
                h["access-control-allow-private-network"] = "true"
            return Response(status_code=204, headers=h)
        if request.method == "POST" and not (request.headers.get("content-type") or "").startswith("application/json"):
            return _err("bad_content_type", "POST bodies must be application/json.", 415)
        try:
            resp = await call_next(request)
        except Exception as e:  # noqa: BLE001
            resp = _err("internal_error", redact(e)[:300], 500)
        if origin is not None:
            resp.headers["access-control-allow-origin"] = origin
            resp.headers["vary"] = "Origin"
        resp.headers["cache-control"] = "no-store"
        resp.headers["x-content-type-options"] = "nosniff"
        resp.headers["referrer-policy"] = "no-referrer"
        return resp

    @app.exception_handler(AuthError)
    async def auth_err(_: Request, e: AuthError):
        return _err(e.code, e.detail, e.status)

    @app.exception_handler(ConnectError)
    async def conn_err(_: Request, e: ConnectError):
        return _err(e.code, redact(e.detail), e.status)

    @app.exception_handler(SSHError)
    async def ssh_err(_: Request, e: SSHError):
        status = 409 if e.code.startswith("host_key") else 502 if e.code == "network_failure" else 400
        return _err(e.code, redact(e.detail), status)

    def session(request: Request) -> Session:
        return pairing.authenticate(request.headers.get("authorization"), request.headers.get("origin"))

    async def body(request: Request) -> dict:
        raw = await request.body()
        if len(raw) > MAX_BODY:
            raise ConnectError("payload_too_large", "Request body too large.", 413)
        if not raw:
            return {}
        try:
            import json

            j = json.loads(raw)
        except ValueError:
            raise ConnectError("invalid_config", "Body is not valid JSON.", 400) from None
        if not isinstance(j, dict):
            raise ConnectError("invalid_config", "Body must be a JSON object.", 400)
        return j

    # ------------------------------------------------------------ worker calls
    def conn_or_409() -> Connection:
        c = state["conn"]
        if c is None:
            raise ConnectError("not_connected", "No GPU is connected. Connect one in GPU Connect.", 409)
        return c

    async def worker(c: Connection, method: str, path: str, json_body: Any = None, timeout: float = 20.0, auth: bool = True) -> httpx.Response:
        headers = {"authorization": f"Bearer {c.worker_token}"} if auth else {}
        try:
            async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{c.worker_port}", transport=transport, timeout=timeout) as client:
                return await client.request(method, path, json=json_body, headers=headers)
        except httpx.TimeoutException:
            raise ConnectError("timeout", f"The worker did not answer within {timeout:g} s.", 504) from None
        except httpx.ConnectError:
            if c.state == "connected":
                c.state = "interrupted"
                c.error = {"error": "connection_interrupted", "detail": "Lost the connection to the worker."}
                raise ConnectError("connection_interrupted", "Lost the connection to the worker. Check the instance and reconnect.", 502) from None
            raise ConnectError("worker_missing", "Nothing is answering on the worker port. Start the CINEINK worker (uvicorn app.main:app) on that machine.", 502) from None
        except (httpx.ReadError, httpx.RemoteProtocolError, httpx.WriteError):
            code = "connection_interrupted" if c.state == "connected" else "worker_missing"
            if c.state == "connected":
                c.state = "interrupted"
                c.error = {"error": code, "detail": "The connection dropped during a request."}
            raise ConnectError(code, "The connection to the worker dropped." if code == "connection_interrupted"
                               else "The tunnel is up but no CINEINK worker answers on the remote port.", 502) from None

    async def verify(c: Connection) -> None:
        """Connected only after authenticated checks pass: /health, then /v1/capabilities WITH the token."""
        h = await worker(c, "GET", "/health", auth=False)
        if h.status_code != 200 or (h.json() or {}).get("service") != "cineink-gpu":
            raise ConnectError("worker_missing", "Something answered on that port, but it is not a CINEINK worker.", 502)
        caps = await worker(c, "GET", "/v1/capabilities")
        if caps.status_code == 401:
            raise ConnectError("auth_failed", "The worker rejected the token. Use the CINEINK_WORKER_TOKEN from the worker's services/gpu/.env.", 401)
        if caps.status_code != 200:
            raise ConnectError("worker_missing", f"Worker capabilities failed ({caps.status_code}).", 502)
        c.capabilities = caps.json()
        sysr = await worker(c, "GET", "/v1/system")
        c.system = sysr.json() if sysr.status_code == 200 else None
        c.state, c.verified_at, c.error = "connected", time.time(), None

    def features(c: Connection) -> list[dict]:
        providers = (c.capabilities or {}).get("providers") or {}
        return negotiate(providers, c.system)

    def install(c: Connection) -> None:
        with lock:
            if state["conn"] is not None:
                c.close()
                raise ConnectError("already_connected", "A GPU is already connected. Disconnect it first.", 409)
            state["conn"] = c

    async def establish(c: Connection) -> dict:
        try:
            await verify(c)
        except Exception:
            c.close()
            raise
        install(c)
        redact.add(c.worker_token)
        return connected_payload(c)

    def connected_payload(c: Connection) -> dict:
        return {"connection": c.summary(), "capabilities": c.capabilities, "system": c.system, "features": features(c),
                "billingNote": BILLING_NOTE if c.kind in ("vast", "custom") else None}

    # ------------------------------------------------------------ public
    @app.get("/health")
    def health() -> dict:
        return {"service": "cineink-connect", "version": __version__, "pairing": "required"}

    @app.post("/v1/pair")
    async def pair(request: Request) -> dict:
        origin = request.headers.get("origin")
        if not origin:
            raise ConnectError("origin_required", "Pairing must come from an allowed browser origin.", 403)
        b = await body(request)
        token, s = pairing.pair(str(b.get("code", ""))[:20], origin)
        return {"token": token, "sessionId": s.id, "expiresAt": _iso(s.expires_at()), "idleTimeoutS": 1800, "maxJobs": s.max_jobs}

    # ------------------------------------------------------------ session
    @app.delete("/v1/session")
    def unpair(s: Session = Depends(session)) -> dict:
        pairing.revoke(s)
        return {"revoked": True}

    @app.post("/v1/session/limits")
    async def limits(request: Request, s: Session = Depends(session)) -> dict:
        b = await body(request)

        def num(key: str, lo: float, hi: float) -> Optional[float]:
            v = b.get(key)
            if v is None or v == "":
                return None
            try:
                f = float(v)
            except (TypeError, ValueError):
                raise ConnectError("invalid_config", f"{key} must be a number.") from None
            if not lo <= f <= hi:
                raise ConnectError("invalid_config", f"{key} must be between {lo:g} and {hi:g}.")
            return f

        mj = num("maxJobs", 1, 1000)
        s.max_jobs = int(mj) if mj is not None else s.max_jobs
        s.budget_usd = num("budgetUsd", 0.01, 10000)
        s.hourly_usd = num("hourlyUsd", 0, 100)
        return session_payload(s)

    def session_payload(s: Session) -> dict:
        c = state["conn"]
        est = None
        if c and s.hourly_usd is not None:
            est = round(s.hourly_usd * (time.time() - c.started_at) / 3600, 4)
        jobs = s.jobs
        return {"id": s.id, "expiresAt": _iso(s.expires_at()), "maxJobs": s.max_jobs, "jobsUsed": len(jobs),
                "budgetUsd": s.budget_usd, "hourlyUsd": s.hourly_usd, "estimatedSpendUsd": est,
                "estimateNote": "Estimate = your $/hour × time connected. Not a provider bill and not a spending cap.",
                "completed": sum(j.status == "ok" for j in jobs), "failed": sum(j.status in ("failed", "timeout") for j in jobs),
                "cancelled": sum(j.status == "cancelled" for j in jobs), "active": sum(j.status == "running" for j in jobs)}

    @app.get("/v1/status")
    def status(s: Session = Depends(session)) -> dict:
        c = state["conn"]
        if c and c.state == "connected" and not c.alive():
            c.state = "interrupted"
            c.error = {"error": "connection_interrupted", "detail": "The SSH tunnel or local worker process exited."}
        return {"companion": {"version": __version__, "workerManaged": cfg.worker_dir is not None},
                "session": session_payload(s), "connection": c.summary() if c else None,
                "billingNote": BILLING_NOTE if c and c.kind in ("vast", "custom") else None}

    @app.get("/v1/history")
    def history(s: Session = Depends(session)) -> dict:
        return {"jobs": [j.dump() for j in s.jobs[-100:]]}

    @app.get("/v1/doctor")
    async def get_doctor(_: Session = Depends(session)) -> dict:
        return await run_in_threadpool(doctor, cfg.worker_dir, cfg.worker_python)

    # ------------------------------------------------------------ connecting
    @app.post("/v1/connect/local")
    async def connect_local(request: Request, _: Session = Depends(session)) -> dict:
        b = await body(request)
        mode = b.get("mode")
        if mode == "attach":
            port = validate_port(b.get("port"), "Worker port")
            token = str(b.get("workerToken") or "")
            if not _TOKEN.match(token):
                raise ConnectError("invalid_config", "Paste the worker's CINEINK_WORKER_TOKEN (16+ visible characters, no spaces).")
            return await establish(Connection("local-attach", f"Local worker · 127.0.0.1:{port}", port, token, host="127.0.0.1"))
        if mode != "managed":
            raise ConnectError("invalid_config", "mode must be managed or attach.")
        if cfg.worker_dir is None or not (cfg.worker_dir / "app" / "main.py").is_file():
            raise ConnectError("worker_missing", "This companion was started without a worker folder. Restart it with --worker-dir path/to/CineInk/services/gpu.", 409)
        token = secrets.token_urlsafe(32)
        port = free_local_port()
        py = cfg.worker_python or sys.executable
        env = {**os.environ, "CINEINK_WORKER_TOKEN": token, "CINEINK_ALLOW_NO_AUTH": "0", "CINEINK_PROVIDERS": cfg.worker_providers,
               "CINEINK_GPU_HOURLY_USD": "0", "CINEINK_CORS_ORIGINS": "", "CINEINK_PARENT_PID": str(os.getpid())}
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        proc = popen([py, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port)], cwd=str(cfg.worker_dir),
                     env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, shell=False, creationflags=flags)
        c = Connection("local-managed", "This computer · managed worker", port, token, process=proc, host="127.0.0.1")
        deadline = time.monotonic() + 120
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise ConnectError("worker_missing", f"The local worker exited during start-up (code {proc.returncode}). Run `python -m cineink_connect doctor`.", 502)
            try:
                await verify(c)
            except ConnectError as e:
                if e.code != "worker_missing" or proc.poll() is not None:
                    c.close()
                    raise
                await asyncio.sleep(1.0)
                continue
            install(c)
            redact.add(c.worker_token)
            return connected_payload(c)
        c.close()
        raise ConnectError("worker_missing", "The local worker did not start within 120 s.", 504)

    @app.post("/v1/ssh/scan")
    async def ssh_scan(request: Request, _: Session = Depends(session)) -> dict:
        b = await body(request)
        host, port = validate_host(str(b.get("host", ""))), validate_port(b.get("port", 22))
        keys = await run_in_threadpool(scan_host_keys, host, port)
        return {"host": host, "port": port, "keys": [k.dump() for k in keys], "known": known.status(host, port, keys),
                "howToVerify": "On the instance itself (Vast: the instance's web terminal), run: for f in /etc/ssh/ssh_host_*_key.pub; do ssh-keygen -lf \"$f\"; done"}

    @app.post("/v1/ssh/trust")
    async def ssh_trust(request: Request, _: Session = Depends(session)) -> dict:
        b = await body(request)
        host, port = validate_host(str(b.get("host", ""))), validate_port(b.get("port", 22))
        fp = str(b.get("fingerprint", ""))
        if not re.match(r"^SHA256:[A-Za-z0-9+/]{43}$", fp):
            raise ConnectError("invalid_config", "Fingerprint must look like SHA256:… (43 characters).")
        if b.get("confirmed") is not True:
            raise ConnectError("confirmation_required", "Confirm that you checked this fingerprint on the instance itself.")
        keys = await run_in_threadpool(scan_host_keys, host, port)
        st = known.status(host, port, keys)
        if st == "mismatch":
            raise SSHError("host_key_mismatch", "A different key is already trusted for this host. CINEINK Connect never replaces a trusted key automatically. "
                           f"If you are sure the instance changed, remove the old entry with: ssh-keygen -R \"{host if port == 22 else f'[{host}]:{port}'}\" -f \"{known.path}\"")
        key = next((k for k in keys if k.fingerprint == fp), None)
        if key is None:
            raise SSHError("host_key_mismatch", "The server is not presenting the fingerprint you confirmed. Nothing was trusted.")
        if st != "match":
            known.trust(host, port, key)
        return {"trusted": True, "host": host, "port": port, "fingerprint": fp}

    @app.post("/v1/connect/ssh")
    async def connect_ssh(request: Request, _: Session = Depends(session)) -> dict:
        b = await body(request)
        kind = b.get("provider")
        if kind not in ("vast", "custom"):
            raise ConnectError("invalid_config", "provider must be vast or custom.")
        if b.get("confirmed") is not True:
            raise ConnectError("confirmation_required", "Confirm the connection details first.")
        host, port, user = validate_host(str(b.get("host", ""))), validate_port(b.get("port", 22)), validate_user(str(b.get("user", "")))
        remote = validate_port(b.get("remotePort", 8000), "Worker port")
        identity = validate_identity(b.get("identityFile") or None, cfg.ssh_dir)
        token = str(b.get("workerToken") or "")
        if not _TOKEN.match(token):
            raise ConnectError("invalid_config", "Paste the worker's CINEINK_WORKER_TOKEN (16+ visible characters, no spaces).")
        if not known.keys_for(host, port):
            raise SSHError("host_key_unknown", "Verify and trust this host's key first (step: Verify host identity).")
        if state["conn"] is not None:
            raise ConnectError("already_connected", "A GPU is already connected. Disconnect it first.", 409)
        local = free_local_port()
        args = build_tunnel_args(find_binary("ssh"), host, port, user, identity, local, remote, known.path)
        tunnel = await run_in_threadpool(lambda: Tunnel(args, local, popen=popen))
        try:
            await run_in_threadpool(tunnel.wait_ready)
        except SSHError:
            tunnel.close()
            raise
        label = ("Vast.ai · " if kind == "vast" else "Remote server · ") + f"{user}@{host}:{port}"
        return await establish(Connection(kind, label, local, token, tunnel=tunnel, host=host))

    @app.post("/v1/disconnect")
    async def disconnect(_: Session = Depends(session)) -> dict:
        with lock:
            c, state["conn"] = state["conn"], None
        if c is None:
            return {"disconnected": False, "detail": "Nothing was connected."}
        cancelled = False
        if c.state == "connected" and c.alive():
            try:
                r = await worker(c, "POST", "/v1/jobs/cancel", json_body={}, timeout=5)
                cancelled = bool(r.status_code == 200 and r.json().get("cancelling"))
            except ConnectError:
                pass
        await run_in_threadpool(c.close)
        redact.discard(c.worker_token)
        return {"disconnected": True, "cancelledRunningJob": cancelled, "billingNote": BILLING_NOTE if c.kind in ("vast", "custom") else None}

    # ------------------------------------------------------------ worker info
    @app.get("/v1/capabilities")
    async def capabilities(_: Session = Depends(session)) -> dict:
        c = conn_or_409()
        return connected_payload(c)

    @app.get("/v1/telemetry")
    async def telemetry(_: Session = Depends(session)) -> dict:
        c = conn_or_409()
        r = await worker(c, "GET", "/v1/system", timeout=15)
        if r.status_code == 200:
            c.system = r.json()
            if c.state == "interrupted" and c.alive():
                c.state, c.error = "connected", None
        return {"connection": c.summary(), "system": c.system, "features": features(c), "measuredAt": _iso(time.time())}

    @app.get("/v1/evidence")
    async def evidence(_: Session = Depends(session)) -> Response:
        c = conn_or_409()
        r = await worker(c, "GET", "/v1/evidence")
        return Response(r.content, status_code=r.status_code, media_type="application/json")

    @app.post("/v1/jobs/cancel")
    async def cancel(_: Session = Depends(session)) -> Response:
        c = conn_or_409()
        r = await worker(c, "POST", "/v1/jobs/cancel", json_body={}, timeout=10)
        return Response(r.content, status_code=r.status_code, media_type="application/json")

    # ------------------------------------------------------------ job proxy (allowlisted)
    def owned_refs(value: Any, s: Session) -> None:
        if isinstance(value, str):
            m = ASSET_REF.match(value)
            if m and m.group(1) not in s.assets:
                raise ConnectError("asset_not_in_session", "That asset belongs to another session.", 403)
        elif isinstance(value, dict):
            for v in value.values():
                owned_refs(v, s)
        elif isinstance(value, list):
            for v in value:
                owned_refs(v, s)

    @app.post("/v1/worker/{path:path}")
    async def job(path: str, request: Request, s: Session = Depends(session)) -> Response:
        if not JOB_PATHS.match(path):
            raise ConnectError("not_found", "Not a worker job route.", 404)
        c = conn_or_409()
        if c.state != "connected":
            raise ConnectError("connection_interrupted", "The connection is interrupted. Reconnect in GPU Connect.", 409)
        if len(s.jobs) >= s.max_jobs:
            raise ConnectError("session_limit", f"This session's limit of {s.max_jobs} generations is reached. Raise it in GPU Connect or pair again.", 429)
        if s.budget_usd is not None and s.hourly_usd is not None:
            est = s.hourly_usd * (time.time() - c.started_at) / 3600
            if est >= s.budget_usd:
                raise ConnectError("budget_reached", f"Your estimated usage (${est:.2f}) reached the budget you set (${s.budget_usd:.2f}). "
                                   "This is CineInk's estimate, not a Vast.ai cap: " + BILLING_NOTE, 402)
        b = await body(request)
        owned_refs(b, s)
        kind = path.split("/")[1]
        rec = JobRecord(id=secrets.token_hex(5), kind=kind, status="running", started_at=time.time())
        s.jobs.append(rec)
        c.last_activity = time.time()
        t0 = time.perf_counter()
        try:
            r = await worker(c, "POST", f"/{path}", json_body=b, timeout=JOB_TIMEOUT_S)
        except ConnectError as e:
            rec.status = "timeout" if e.code == "timeout" else "failed"
            rec.error, rec.seconds = f"{e.code}: {redact(e.detail)}"[:240], round(time.perf_counter() - t0, 2)
            raise
        finally:
            c.last_activity = time.time()
        rec.seconds, rec.http_status = round(time.perf_counter() - t0, 2), r.status_code
        try:
            j = r.json()
        except ValueError:
            j = None
        if r.status_code == 200 and isinstance(j, dict):
            rec.status = "ok"
            m = ASSET_REF.match(str(j.get("url", "")))
            if m:
                s.assets.add(m.group(1))
            p = j.get("provenance") or {}
            rec.gpu, rec.model, rec.provider = p.get("gpu"), p.get("model"), p.get("provider")
        else:
            code = (j or {}).get("error") if isinstance(j, dict) else None
            rec.status = {"cancelled": "cancelled", "timeout": "timeout"}.get(str(code), "failed")
            rec.error = redact(f"{code or r.status_code}: {(j or {}).get('detail', '') if isinstance(j, dict) else ''}")[:240]
        return Response(r.content, status_code=r.status_code, media_type=r.headers.get("content-type", "application/json"))

    @app.get("/v1/worker/assets/{name}")
    async def asset(name: str, s: Session = Depends(session)) -> Response:
        if not ASSET_NAME.match(name) or name not in s.assets:
            raise ConnectError("asset_not_in_session", "Unknown asset for this session.", 404)
        c = conn_or_409()
        r = await worker(c, "GET", f"/assets/{name}", timeout=60)
        return Response(r.content, status_code=r.status_code, media_type=r.headers.get("content-type", "application/octet-stream"))

    app.state.pairing, app.state.redact, app.state.conn_state, app.state.known = pairing, redact, state, known
    return app


def parse_origins(extra: list[str]) -> frozenset[str]:
    from .security import DEFAULT_ORIGINS

    return frozenset(validate_origin(o) for o in [*DEFAULT_ORIGINS, *extra])
