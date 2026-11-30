"""`python -m cineink_connect [serve|doctor]` — see docs/GPU_CONNECT.md."""
from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from . import __version__
from .hardware import doctor


class _RedactFilter(logging.Filter):
    def __init__(self, redact):
        super().__init__()
        self.redact = redact

    def filter(self, record: logging.LogRecord) -> bool:
        record.msg = self.redact(record.getMessage())
        record.args = ()
        return True


def _default_worker_dir() -> Path | None:
    here = Path(__file__).resolve().parents[2] / "gpu"
    return here if (here / "app" / "main.py").is_file() else None


def _default_worker_python(worker_dir: Path | None) -> str | None:
    if not worker_dir:
        return None
    for p in (worker_dir / ".venv" / "Scripts" / "python.exe", worker_dir / ".venv" / "bin" / "python"):
        if p.is_file():
            return str(p)
    return sys.executable


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="cineink_connect", description="CINEINK Connect companion (loopback only).")
    sub = ap.add_subparsers(dest="cmd")
    serve = sub.add_parser("serve", help="Run the companion (default).")
    for p in (ap, serve):
        p.add_argument("--port", type=int, default=7865)
        p.add_argument("--allow-origin", action="append", default=[], help="Extra exact origin, e.g. a preview deployment URL. Repeatable.")
        p.add_argument("--worker-dir", type=Path, default=None, help="services/gpu folder for a managed local worker.")
        p.add_argument("--worker-python", default=None)
        p.add_argument("--worker-providers", default="diffusers,openclip,kokoro,llm", help="CINEINK_PROVIDERS for the managed worker (use 'mock' to test without a GPU).")
    d = sub.add_parser("doctor", help="Check this computer's GPU, drivers and worker environment.")
    d.add_argument("--worker-dir", type=Path, default=None)
    args = ap.parse_args(argv)

    worker_dir = args.worker_dir or _default_worker_dir()
    if args.cmd == "doctor":
        print(json.dumps(doctor(worker_dir, _default_worker_python(worker_dir)), indent=2))
        return 0

    import uvicorn

    from .app import Config, create_app, parse_origins

    try:
        origins = parse_origins(args.allow_origin)
    except ValueError as e:
        print(f"error: {e}", file=sys.stderr)
        return 2
    cfg = Config(port=args.port, origins=origins, worker_dir=worker_dir, worker_python=args.worker_python or _default_worker_python(worker_dir),
                 worker_providers=args.worker_providers)

    def announce(code: str) -> None:
        print(f"\n  Pairing code: {code}   (valid 5 minutes, single use; type it into CineInk's GPU Connect)\n", flush=True)

    print(f"CINEINK Connect {__version__} - listening on http://127.0.0.1:{cfg.port} (loopback only)")
    print("Allowed sites: " + ", ".join(sorted(origins)))
    print(f"Managed local worker: {worker_dir or 'not configured'}" + (f"  providers={cfg.worker_providers}" if worker_dir else ""))
    print("Press Ctrl+C to stop. Stopping ends every pairing and closes any SSH tunnel; it does NOT stop a rented cloud GPU.", flush=True)
    app = create_app(cfg, announce=announce)
    logging.getLogger().addFilter(_RedactFilter(app.state.redact))
    uvicorn.run(app, host="127.0.0.1", port=cfg.port, log_level="warning")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
