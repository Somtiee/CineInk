"""CINEINK GPU worker (FastAPI).

Auth: every /v1 and /assets route requires `Authorization: Bearer $CINEINK_WORKER_TOKEN`,
unless CINEINK_ALLOW_NO_AUTH=1 (local development only).

Job controls (guards.py), checked before any provider runs:
  emergency stop -> 503, hourly limit -> 429, concurrency/queue wait -> 429,
  per-job timeout -> 504, budget -> 402.
"""
from __future__ import annotations

import asyncio
import base64
import io
import os
import hmac
import logging
from typing import Callable, Optional, TypeVar

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import ValidationError

from . import __version__
from .config import Settings
from .evidence import BudgetExceeded, EvidenceLog, utcnow
from .guards import Busy, Disabled, JobCancelled, JobGate, JobTimeout, KillSwitch, RateLimited, request_cancel
from .modelstore import peak_vram_mb, reset_peak_vram
from .providers.base import AssetStore, gpu_name
from .registry import Registry, build
from .safety import check_content
from .system import system_info
from .schemas import (
    AssetRef, Capabilities, ConsistencyRequest, ConsistencyResult, EvidenceEntry, JobLimits, MotionRequest, Provenance,
    RenderRequest, Screenplay, StoryInput, VoiceRequest,
)

T = TypeVar("T")
log = logging.getLogger("cineink")


def create_app(settings: Optional[Settings] = None, registry: Optional[Registry] = None) -> FastAPI:
    settings = settings or Settings()
    if not settings.token and not settings.allow_no_auth:
        raise RuntimeError("Set CINEINK_WORKER_TOKEN (or CINEINK_ALLOW_NO_AUTH=1 for local dev only).")
    reg = registry or build(settings)
    store = AssetStore(settings.asset_dir)
    evidence = EvidenceLog(settings.evidence_path, settings.budget_usd, settings.gpu_hourly_usd)
    gate = JobGate(settings.max_jobs_per_hour, settings.max_concurrent, settings.max_queue_wait_s, settings.job_timeout_s)
    kill = KillSwitch(settings.disable_flag, settings.disabled)
    gpu = gpu_name()

    app = FastAPI(title="CINEINK GPU worker", version=__version__)
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET", "POST"], allow_headers=["authorization", "content-type"])

    def auth(request: Request) -> None:
        if not settings.token:
            return
        header = request.headers.get("authorization", "")
        if not hmac.compare_digest(header, f"Bearer {settings.token}"):
            raise HTTPException(status_code=401, detail="unauthorized")

    @app.exception_handler(HTTPException)
    async def http_err(_: Request, exc: HTTPException):
        return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)

    @app.exception_handler(Disabled)
    async def disabled_err(_: Request, exc: Disabled):
        return JSONResponse({"error": "disabled", "detail": str(exc)}, status_code=503)

    @app.exception_handler(RateLimited)
    async def rate_err(_: Request, exc: RateLimited):
        return JSONResponse({"error": "rate_limited", "detail": str(exc)}, status_code=429, headers={"retry-after": "60"})

    @app.exception_handler(Busy)
    async def busy_err(_: Request, exc: Busy):
        return JSONResponse({"error": "busy", "detail": str(exc)}, status_code=429, headers={"retry-after": "5"})

    @app.exception_handler(JobTimeout)
    async def timeout_err(_: Request, exc: JobTimeout):
        return JSONResponse({"error": "timeout", "detail": str(exc)}, status_code=504)

    @app.exception_handler(JobCancelled)
    async def cancel_err(_: Request, exc: JobCancelled):
        return JSONResponse({"error": "cancelled", "detail": str(exc)}, status_code=409)

    @app.exception_handler(BudgetExceeded)
    async def budget_err(_: Request, exc: BudgetExceeded):
        return JSONResponse({"error": "budget_exceeded", "detail": str(exc)}, status_code=402)

    def guard(text: str) -> None:
        reasons = check_content(text)
        if reasons:
            raise HTTPException(status_code=422, detail=" ".join(reasons))

    async def run_job(kind: str, provider, fn: Callable[[], T], meta: Optional[dict] = None) -> tuple[T, object]:
        if kill.disabled:
            raise Disabled(kill.reason or "emergency stop")

        def work():
            with gate.slot():
                with evidence.job(kind, provider.name, provider.model, gpu if provider.gpu_backed else None, log=provider.gpu_backed) as rec:
                    rev = getattr(provider, "revision", None)
                    rec.meta = {**(meta or {}), **({"revision": str(rev)} if rev else {})} or None
                    reset_peak_vram()
                    try:
                        return fn(), rec
                    finally:
                        rec.vram_peak_mb = peak_vram_mb()

        try:
            # Cancellable providers (SDXL) abort themselves at the deadline; this outer
            # wait answers the client even if a provider cannot be interrupted. The slot
            # stays held until that thread really finishes, so nothing overlaps it.
            return await asyncio.wait_for(run_in_threadpool(work), timeout=settings.job_timeout_s + 5)
        except asyncio.TimeoutError as e:
            raise JobTimeout(f"job exceeded {settings.job_timeout_s:g}s") from e

    def prov(provider, rec, seed: Optional[int] = None) -> Provenance:
        source = "gpu-live" if provider.gpu_backed else ("mock" if provider.name == "mock" else "server")
        return Provenance(source=source, provider=provider.name, model=provider.model, gpu=gpu if provider.gpu_backed else None,
                          seconds=rec.seconds, est_cost_usd=rec.cost if provider.gpu_backed else None, seed=seed, job_id=rec.job_id, created_at=utcnow())

    def resolve(url: str):
        try:
            return store.resolve(url)
        except (ValueError, FileNotFoundError) as e:
            raise HTTPException(status_code=400, detail=f"bad asset url: {e}") from e

    @app.get("/health")
    def health():
        return {"ok": True, "service": "cineink-gpu", "version": __version__}

    @app.get("/v1/capabilities", dependencies=[Depends(auth)])
    def capabilities() -> dict:
        return Capabilities(service="cineink-gpu", version=__version__, gpu=gpu, providers=reg.names(),
                            budget_usd=settings.budget_usd, spent_usd=evidence.spent(),
                            disabled=kill.disabled, disabled_reason=kill.reason,
                            limits=JobLimits(max_jobs_per_hour=settings.max_jobs_per_hour, max_concurrent=settings.max_concurrent,
                                             job_timeout_s=settings.job_timeout_s, jobs_last_hour=gate.jobs_last_hour()),
                            models=reg.manager.status() if reg.manager else None).dump()

    @app.post("/v1/admin/disable", dependencies=[Depends(auth)])
    async def admin_disable(request: Request) -> dict:
        """Emergency stop: refuse every new job until re-enabled. Running jobs finish or time out."""
        try:
            body = await request.json()
        except Exception:  # noqa: BLE001 — empty body is fine
            body = {}
        reason = str((body or {}).get("reason") or "emergency stop by operator")
        kill.disable(reason)
        log.warning("EMERGENCY STOP: %s", reason)
        return {"disabled": True, "reason": kill.reason}

    @app.post("/v1/jobs/cancel", dependencies=[Depends(auth)])
    def cancel_jobs() -> dict:
        """Cancel the running job at its next checkpoint (SDXL: next denoising step). Queued requests are unaffected."""
        running = gate.running
        if running:
            request_cancel()
        return {"cancelling": bool(running), "running": running}

    @app.post("/v1/admin/warmup", dependencies=[Depends(auth)])
    async def warmup(request: Request) -> dict:
        """Load a provider's weights now (logged as kind=warmup, separate from inference)."""
        try:
            body = await request.json()
        except Exception:  # noqa: BLE001
            body = {}
        cap = str((body or {}).get("capability", "image"))
        provider = {"image": reg.image, "consistency": reg.consistency, "voice": reg.voice, "story": reg.story}.get(cap)
        if provider is None:
            raise HTTPException(status_code=422, detail="capability must be image|consistency|voice|story")
        getter = getattr(provider, "get", None)
        _, rec = await run_job("warmup", provider, (lambda: getter()) if callable(getter) and hasattr(provider, "loaded") else (lambda: None), {"capability": cap})
        return {"capability": cap, "provider": provider.name, "model": provider.model, "seconds": rec.seconds, "vramPeakMb": rec.vram_peak_mb}

    @app.post("/v1/admin/enable", dependencies=[Depends(auth)])
    def admin_enable() -> dict:
        if not kill.enable():
            raise HTTPException(status_code=409, detail="CINEINK_DISABLED=1 is set on the worker; change it there and restart")
        log.warning("Emergency stop lifted")
        return {"disabled": False, "reason": None}

    @app.post("/v1/story/direct", dependencies=[Depends(auth)])
    async def story(inp: StoryInput) -> dict:
        guard(f"{inp.title}\n{inp.text}")
        try:
            sp, _ = await run_job("story", reg.story, lambda: reg.story.direct(inp))
        except (ValidationError, ValueError) as e:
            raise HTTPException(status_code=422, detail=f"story director produced invalid screenplay: {str(e)[:300]}") from e
        return Screenplay.model_validate(sp).dump()

    @app.post("/v1/images/render", dependencies=[Depends(auth)])
    async def render(req: RenderRequest) -> dict:
        guard(f"{req.prompt}\n{req.prompt2 or ''}")
        ip = resolve(req.ip_adapter_image_url) if req.ip_adapter_image_url else None
        url, path = store.new_path("png")
        meta = {"seed": req.seed, "width": req.width, "height": req.height, "steps": req.steps, "guidance": req.guidance,
                "sampler": req.sampler or "default", "ipAdapterScale": req.ip_adapter_scale if ip else 0.0,
                "kind": req.kind or "panel", "ipTarget": os.environ.get("CINEINK_IP_TARGET", "all") if ip else None}
        _, rec = await run_job("image", reg.image, lambda: reg.image.render(req, path, ip), meta)
        return AssetRef(url=url, kind="image", width=req.width, height=req.height, provenance=prov(reg.image, rec, req.seed)).dump()

    @app.post("/v1/consistency/score", dependencies=[Depends(auth)])
    async def consistency(req: ConsistencyRequest) -> dict:
        anchor = resolve(req.anchor_url)
        cands = [resolve(u) for u in req.candidate_urls]
        if req.candidate_boxes is not None and len(req.candidate_boxes) != len(cands):
            raise HTTPException(status_code=422, detail="candidateBoxes must match candidateUrls one-to-one")
        scores, rec = await run_job("consistency", reg.consistency,
                                    lambda: reg.consistency.score(anchor, cands, req.anchor_box, req.candidate_boxes))
        return ConsistencyResult(method=reg.consistency.method, scores=scores, provenance=prov(reg.consistency, rec)).dump()

    @app.post("/v1/voice/synthesize", dependencies=[Depends(auth)])
    async def voice(req: VoiceRequest) -> dict:
        guard(req.text)
        url, path = store.new_path("wav")
        dur, rec = await run_job("voice", reg.voice, lambda: reg.voice.synthesize(req, path))
        return AssetRef(url=url, kind="audio", duration_sec=round(dur, 3), provenance=prov(reg.voice, rec)).dump()

    @app.post("/v1/motion/render", dependencies=[Depends(auth)])
    async def motion(req: MotionRequest) -> dict:
        if reg.motion is None:
            raise HTTPException(status_code=503, detail="ffmpeg not installed on worker")
        imgs = [resolve(c.image_url) for c in req.clips]
        auds = [resolve(c.audio_url) if c.audio_url else None for c in req.clips]
        url, path = store.new_path("mp4")
        dur, rec = await run_job("motion", reg.motion, lambda: reg.motion.render(req, imgs, auds, path))
        return AssetRef(url=url, kind="video", duration_sec=dur, provenance=prov(reg.motion, rec)).dump()

    @app.get("/v1/system", dependencies=[Depends(auth)])
    def system() -> dict:
        """GPU Connect telemetry: nvidia-smi, torch CUDA, disk and cached weights. Read, never estimated."""
        info = system_info(settings.data_dir, __version__, reg.names())
        info["jobs"] = {"running": gate.running, "lastHour": gate.jobs_last_hour(), "maxConcurrent": settings.max_concurrent}
        return info

    @app.post("/v1/assets/upload", dependencies=[Depends(auth)])
    async def upload(request: Request) -> dict:
        """Store a user-supplied image (data URL) so it can be an IP-Adapter or consistency reference.
        Decoded and re-encoded by Pillow as PNG: only real images under 12 MB / 4096 px are kept."""
        body = await request.body()
        if len(body) > 16_000_000:
            raise HTTPException(status_code=413, detail="image too large (max 12 MB)")
        try:
            data_url = str((await request.json()).get("dataUrl", ""))
            head, b64 = data_url.split(",", 1)
            if not head.startswith("data:image/") or ";base64" not in head:
                raise ValueError("not an image data URL")
            raw = base64.b64decode(b64, validate=True)
            from PIL import Image

            im = Image.open(io.BytesIO(raw))
            if im.format not in ("PNG", "JPEG", "WEBP"):
                raise ValueError(f"unsupported format {im.format}")
            if max(im.size) > 4096:
                raise ValueError("image larger than 4096 px")
            im = im.convert("RGB")
        except HTTPException:
            raise
        except Exception as e:  # noqa: BLE001
            raise HTTPException(status_code=422, detail=f"invalid image: {str(e)[:120]}") from e
        url, path = store.new_path("png")
        im.save(path, format="PNG")
        return {"url": url, "kind": "image", "width": im.width, "height": im.height}

    @app.get("/v1/evidence", dependencies=[Depends(auth)])
    def get_evidence() -> list[dict]:
        return [e.dump() for e in evidence.entries()]

    @app.get("/assets/{name}", dependencies=[Depends(auth)])
    def asset(name: str):
        return FileResponse(resolve(f"/assets/{name}"))

    app.state.settings, app.state.registry, app.state.evidence = settings, reg, evidence
    app.state.gate, app.state.kill = gate, kill
    return app


def _default_app() -> FastAPI:
    logging.basicConfig(level=logging.INFO)
    from .parentwatch import start as watch_parent

    watch_parent()  # GPU Connect: exit if the companion that launched us dies
    return create_app()


# `uvicorn app.main:app` — constructed lazily so importing this module in tests has no side effects.
def __getattr__(name: str):
    if name == "app":
        return _default_app()
    raise AttributeError(name)


__all__ = ["create_app", "EvidenceEntry"]
