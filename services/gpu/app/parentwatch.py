"""Exit when the process that launched us is gone (GPU Connect managed workers).

CINEINK Connect starts a local worker with CINEINK_PARENT_PID set. If the companion is killed
without a clean shutdown, this watchdog stops the worker so it does not keep holding the GPU.
"""
from __future__ import annotations

import logging
import os
import sys
import threading
import time

log = logging.getLogger("cineink.parentwatch")


def pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if sys.platform == "win32":
        import ctypes

        SYNCHRONIZE, WAIT_TIMEOUT = 0x00100000, 0x102
        k = ctypes.windll.kernel32  # type: ignore[attr-defined]
        h = k.OpenProcess(SYNCHRONIZE, False, pid)
        if not h:
            return False
        try:
            return k.WaitForSingleObject(h, 0) == WAIT_TIMEOUT
        finally:
            k.CloseHandle(h)
    try:
        os.kill(pid, 0)  # POSIX: signal 0 only checks existence
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def start(interval_s: float = 3.0) -> bool:
    raw = os.environ.get("CINEINK_PARENT_PID", "")
    if not raw.isdigit():
        return False
    pid = int(raw)

    def watch() -> None:
        while True:
            time.sleep(interval_s)
            if not pid_alive(pid):
                log.warning("launcher (pid %s) is gone; stopping the worker", pid)
                os._exit(0)

    threading.Thread(target=watch, name="parentwatch", daemon=True).start()
    return True
