"""Server-side job controls (Prompt 6): rate limit, concurrency, timeouts, emergency stop.

These run before any provider is called, so they protect paid GPU time even if the
web proxy is misconfigured. All limits come from environment variables (see config.py).
"""
from __future__ import annotations

import threading
import time
from collections import deque
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional


class Disabled(Exception):
    """Emergency stop is on: no jobs are accepted."""


class RateLimited(Exception):
    pass


class Busy(Exception):
    pass


class JobTimeout(Exception):
    pass


class JobCancelled(Exception):
    pass


_local = threading.local()
_cancel = threading.Event()


def request_cancel() -> None:
    """Ask the running job(s) to stop at their next checkpoint (SDXL: the next denoising step)."""
    _cancel.set()


def current_deadline() -> Optional[float]:
    """Monotonic deadline of the job running on this thread (None outside a job)."""
    return getattr(_local, "deadline", None)


def check_deadline() -> None:
    """Providers call this between steps (e.g. SDXL step callback) to abort overrunning jobs."""
    d = current_deadline()
    if d is None:
        return
    if _cancel.is_set():
        raise JobCancelled("cancelled by operator")
    if time.monotonic() > d:
        raise JobTimeout("job exceeded CINEINK_JOB_TIMEOUT_S")


class KillSwitch:
    """Disabled when CINEINK_DISABLED=1 (env, cannot be lifted by API) or the DISABLED file exists."""

    def __init__(self, flag_file: Path, env_disabled: bool):
        self.flag_file = flag_file
        self.env_disabled = env_disabled

    @property
    def disabled(self) -> bool:
        return self.env_disabled or self.flag_file.exists()

    @property
    def reason(self) -> Optional[str]:
        if self.env_disabled:
            return "CINEINK_DISABLED=1 on the worker"
        if self.flag_file.exists():
            return self.flag_file.read_text(encoding="utf-8").strip() or "emergency stop"
        return None

    def disable(self, reason: str) -> None:
        self.flag_file.parent.mkdir(parents=True, exist_ok=True)
        self.flag_file.write_text(reason[:200] or "emergency stop", encoding="utf-8")

    def enable(self) -> bool:
        """Returns False when the env switch keeps the worker disabled."""
        self.flag_file.unlink(missing_ok=True)
        return not self.env_disabled


class JobGate:
    """Sliding-window hourly limit + bounded concurrency with a bounded queue wait."""

    def __init__(self, max_per_hour: int, max_concurrent: int, queue_wait_s: float, timeout_s: float, clock=time.monotonic):
        self.max_per_hour = max_per_hour
        self.max_concurrent = max_concurrent
        self.queue_wait_s = queue_wait_s
        self.timeout_s = timeout_s
        self._clock = clock
        self._starts: deque[float] = deque()
        self._lock = threading.Lock()
        self._sem = threading.BoundedSemaphore(max_concurrent)
        self._running = 0

    def jobs_last_hour(self) -> int:
        with self._lock:
            self._prune()
            return len(self._starts)

    @property
    def running(self) -> int:
        return self._running

    def _prune(self) -> None:
        cutoff = self._clock() - 3600
        while self._starts and self._starts[0] < cutoff:
            self._starts.popleft()

    @contextmanager
    def slot(self) -> Iterator[None]:
        with self._lock:
            self._prune()
            if len(self._starts) >= self.max_per_hour:
                raise RateLimited(f"limit of {self.max_per_hour} jobs per hour reached")
        if not self._sem.acquire(timeout=self.queue_wait_s):
            raise Busy(f"worker busy — {self.max_concurrent} job(s) running, waited {self.queue_wait_s:g}s")
        with self._lock:
            self._starts.append(self._clock())
            self._running += 1
            if self._running == 1:
                _cancel.clear()  # a cancel only applies to jobs that were running when it was sent
        _local.deadline = time.monotonic() + self.timeout_s
        try:
            yield
        finally:
            _local.deadline = None
            with self._lock:
                self._running -= 1
            self._sem.release()
