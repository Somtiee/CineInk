"""`python -m cineink_connect [serve|doctor]` — see docs/GPU_CONNECT.md."""
from __future__ import annotations

import argparse
import json
import logging
import sys
import threading
from pathlib import Path
from typing import Callable

from . import __version__
from .hardware import doctor
from .security import validate_origin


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


def pair_link(site: str, code: str) -> str:
    """The code goes after '#': browsers never send the fragment to any server (not even the CineInk site)."""
    return f"{site}/connect#pair={code}"


def _open_when_ready(port: int, link: Callable[[], str], timeout_s: float = 20.0) -> bool:
    import socket
    import time
    import webbrowser

    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                break
        except OSError:
            time.sleep(0.2)
    else:
        return False
    print("  Opening your browser to pair (one click). If it doesn't open, use the link above.", flush=True)
    return webbrowser.open(link())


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
        p.add_argument("--site", default="https://cineink.vercel.app", help="CineInk site to open for one-click pairing (must be an allowed origin).")
        p.add_argument("--no-browser", action="store_true", help="Don't open the browser; pair by typing the code instead.")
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

    try:
        site = validate_origin(args.site)
    except ValueError as e:
        print(f"error: --site {e}", file=sys.stderr)
        return 2
    if site not in origins:
        print(f"error: --site {site} is not an allowed origin; add --allow-origin {site}", file=sys.stderr)
        return 2

    def announce(code: str) -> None:
        print(f"\n  Pairing code: {code}   (valid 5 minutes, single use)\n  One-click pairing link: {pair_link(site, code)}\n", flush=True)

    print(f"CINEINK Connect {__version__} - listening on http://127.0.0.1:{cfg.port} (loopback only)")
    print("Allowed sites: " + ", ".join(sorted(origins)))
    print(f"Managed local worker: {worker_dir or 'not configured'}" + (f"  providers={cfg.worker_providers}" if worker_dir else ""))
    print("Press Ctrl+C to stop. Stopping ends every pairing and closes any SSH tunnel; it does NOT stop a rented cloud GPU.", flush=True)
    app = create_app(cfg, announce=announce)
    logging.getLogger().addFilter(_RedactFilter(app.state.redact))
    pairing = app.state.pairing
    pairing.start_auto_rotate()
    if not args.no_browser:
        threading.Thread(target=_open_when_ready, args=(cfg.port, lambda: pair_link(site, pairing.current_code)), daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=cfg.port, log_level="warning")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
