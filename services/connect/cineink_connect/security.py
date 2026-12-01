"""Browser-facing security for the companion: Host/Origin checks, pairing, sessions, redaction.

Threat model (docs/GPU_CONNECT_SECURITY.md):
- Any web page the user visits can try to reach 127.0.0.1. Exact Origin allowlisting stops other sites;
  exact Host checking stops DNS rebinding (a hostile name that resolves to 127.0.0.1).
- CORS is not authentication. Every sensitive route also needs a session token, which can only be
  obtained by typing the pairing code printed in the companion's own terminal.
- Session tokens live in companion memory only (stored as SHA-256), expire, and are bound to the
  Origin that paired them.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import threading
import time
from dataclasses import dataclass, field
from typing import Callable, Iterable, Optional
from urllib.parse import urlsplit

PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I
PAIR_TTL_S = 300.0
PAIR_MAX_FAILURES = 5
SESSION_TTL_S = 4 * 3600.0
SESSION_IDLE_S = 30 * 60.0
DEFAULT_SESSION_MAX_JOBS = 200

DEFAULT_ORIGINS = ("https://cineink.vercel.app", "http://localhost:3000", "http://127.0.0.1:3000")
_ORIGIN_RE = re.compile(r"^(https://[a-z0-9.-]+(:\d{1,5})?|http://(localhost|127\.0\.0\.1)(:\d{1,5})?)$")


def validate_origin(origin: str) -> str:
    """An allowlisted origin must be exact: https://host[:port], or http only for loopback. No wildcards, no paths."""
    o = origin.strip().rstrip("/").lower()
    if not _ORIGIN_RE.match(o):
        raise ValueError(f"not an allowed origin form: {origin!r} (use https://host or http://localhost:port)")
    parts = urlsplit(o)
    if parts.path or parts.query or parts.fragment:
        raise ValueError("origin must not have a path")
    return o


def allowed_hosts(port: int) -> frozenset[str]:
    return frozenset({f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"})


def host_ok(host_header: Optional[str], port: int) -> bool:
    return (host_header or "").lower() in allowed_hosts(port)


# ---------------------------------------------------------------- redaction
_BEARER = re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]+")
_KEYVAL = re.compile(r"(?i)((?:token|password|passphrase|secret|api[_-]?key)[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+")
_PRIVKEY = re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)")


class Redactor:
    """Removes known secrets and secret-shaped strings from anything that leaves the companion."""

    def __init__(self) -> None:
        self._secrets: set[str] = set()
        self._lock = threading.Lock()

    def add(self, *values: Optional[str]) -> None:
        with self._lock:
            for v in values:
                if v and len(v) >= 6:
                    self._secrets.add(v)

    def discard(self, value: Optional[str]) -> None:
        with self._lock:
            self._secrets.discard(value or "")

    def __call__(self, text: object) -> str:
        s = str(text)
        with self._lock:
            known = sorted(self._secrets, key=len, reverse=True)
        for v in known:
            s = s.replace(v, "[redacted]")
        s = _PRIVKEY.sub("[redacted private key]", s)
        s = _BEARER.sub(r"\1[redacted]", s)
        return _KEYVAL.sub(r"\1[redacted]", s)


# ---------------------------------------------------------------- pairing
def _new_code() -> str:
    raw = "".join(secrets.choice(PAIR_ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


def _norm_code(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", code.upper())


@dataclass
class JobRecord:
    id: str
    kind: str
    status: str  # running | ok | failed | cancelled | timeout
    started_at: float
    seconds: Optional[float] = None
    http_status: Optional[int] = None
    error: Optional[str] = None
    gpu: Optional[str] = None
    model: Optional[str] = None
    provider: Optional[str] = None

    def dump(self) -> dict:
        return {
            "id": self.id, "kind": self.kind, "status": self.status,
            "startedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self.started_at)),
            "seconds": self.seconds, "httpStatus": self.http_status, "error": self.error,
            "gpu": self.gpu, "model": self.model, "provider": self.provider,
        }


@dataclass
class Session:
    id: str
    token_hash: str
    origin: str
    created: float
    last_seen: float
    max_jobs: int = DEFAULT_SESSION_MAX_JOBS
    budget_usd: Optional[float] = None  # user-entered estimate, not a provider cap
    hourly_usd: Optional[float] = None  # user-entered $/h of their own rental
    jobs: list[JobRecord] = field(default_factory=list)
    assets: set[str] = field(default_factory=set)  # worker asset names this session created or uploaded

    def expires_at(self) -> float:
        return min(self.created + SESSION_TTL_S, self.last_seen + SESSION_IDLE_S)


class AuthError(Exception):
    def __init__(self, code: str, detail: str, status: int = 401):
        super().__init__(detail)
        self.code, self.detail, self.status = code, detail, status


class PairingManager:
    """One pairing code at a time, shown only in the companion's terminal. Single use, 5-minute life,
    rotated after 5 wrong guesses. Successful pairing returns a session token (shown to the browser once)."""

    def __init__(self, announce: Callable[[str], None] = print, clock: Callable[[], float] = time.time):
        self._announce = announce
        self._clock = clock
        self._lock = threading.Lock()
        self._code = ""
        self._code_expires = 0.0
        self._failures = 0
        self.sessions: dict[str, Session] = {}  # by token hash
        self.rotate()

    # -- code
    def rotate(self) -> str:
        with self._lock:
            self._code = _new_code()
            self._code_expires = self._clock() + PAIR_TTL_S
            self._failures = 0
            code = self._code
        self._announce(code)
        return code

    @property
    def current_code(self) -> str:  # tests and the CLI only; never served over HTTP
        return self._code

    def rotate_if_expired(self) -> bool:
        """Show a fresh code as soon as the old one expires, so the terminal never shows a dead code."""
        with self._lock:
            expired = self._clock() > self._code_expires
        if expired:
            self.rotate()
        return expired

    def start_auto_rotate(self, interval_s: float = 5.0) -> threading.Thread:
        def loop() -> None:
            while True:
                time.sleep(interval_s)
                self.rotate_if_expired()

        t = threading.Thread(target=loop, name="pairing-rotate", daemon=True)
        t.start()
        return t

    def pair(self, code: str, origin: str) -> tuple[str, Session]:
        now = self._clock()
        rotate = False
        with self._lock:
            if now > self._code_expires:
                rotate = True
                err = AuthError("pairing_expired", "That pairing code expired. A new one is shown in the CINEINK Connect window.")
            elif not hmac.compare_digest(_norm_code(code), _norm_code(self._code)):
                self._failures += 1
                rotate = self._failures >= PAIR_MAX_FAILURES
                err = AuthError("pairing_failed", "Wrong pairing code." + (" Too many attempts: a new code is shown in the CINEINK Connect window." if rotate else ""))
            else:
                err = None
        if err:
            if rotate:
                self.rotate()
            raise err
        token = secrets.token_urlsafe(32)
        h = hashlib.sha256(token.encode()).hexdigest()
        s = Session(id=secrets.token_hex(6), token_hash=h, origin=origin, created=now, last_seen=now)
        with self._lock:
            self._purge(now)
            self.sessions[h] = s
        self.rotate()  # single use
        return token, s

    # -- sessions
    def _purge(self, now: float) -> None:
        for h in [h for h, s in self.sessions.items() if s.expires_at() < now]:
            del self.sessions[h]

    def authenticate(self, authorization: Optional[str], origin: Optional[str]) -> Session:
        now = self._clock()
        m = re.match(r"^Bearer ([A-Za-z0-9_-]{20,128})$", authorization or "")
        if not m:
            raise AuthError("auth_required", "Pair this tab with CINEINK Connect first.")
        h = hashlib.sha256(m.group(1).encode()).hexdigest()
        with self._lock:
            self._purge(now)
            s = self.sessions.get(h)
            if s is None:
                raise AuthError("session_expired", "This pairing has expired or was revoked. Pair again with the code in the CINEINK Connect window.")
            if (origin or "") != s.origin:
                raise AuthError("origin_mismatch", "This session belongs to a different site.", 403)
            s.last_seen = now
            return s

    def revoke(self, session: Session) -> None:
        with self._lock:
            self.sessions.pop(session.token_hash, None)

    def revoke_all(self) -> int:
        with self._lock:
            n = len(self.sessions)
            self.sessions.clear()
            return n

    def active(self) -> Iterable[Session]:
        with self._lock:
            self._purge(self._clock())
            return list(self.sessions.values())
