"""SSH port forwarding to a user's own GPU worker, with strict input validation and host-key checks.

- Inputs are structured fields (host, port, user, identity file, remote worker port), never a pasted
  command. Each is validated against a strict pattern before it reaches OpenSSH.
- OpenSSH is called with an argument list (no shell), `--` before the destination, `-F none` so no
  config file can inject ProxyCommand/LocalCommand, and `BatchMode=yes` so it never prompts.
- Host keys: StrictHostKeyChecking=yes against CINEINK Connect's own known_hosts file. A key is only
  added after the user confirms its fingerprint, and a changed key is never replaced automatically.
- The forward is loopback to loopback: 127.0.0.1:<local> -> 127.0.0.1:<remote worker port>.
"""
from __future__ import annotations

import base64
import hashlib
import ipaddress
import os
import re
import shutil
import socket
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional

_HOSTNAME = re.compile(r"^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9-]{1,63}(?<!-))*\.?$")
_USER = re.compile(r"^[a-z_][a-z0-9_.-]{0,31}$")
KEY_TYPES = ("ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521", "rsa-sha2-512", "rsa-sha2-256", "ssh-rsa")
_FPR = re.compile(r"^SHA256:[A-Za-z0-9+/]{43}$")


class SSHError(Exception):
    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code, self.detail = code, detail


def validate_host(host: str) -> str:
    h = (host or "").strip()
    if not h or h.startswith("-") or len(h) > 253:
        raise SSHError("invalid_config", "Host must be a hostname or IP address.")
    try:
        ip = ipaddress.ip_address(h.strip("[]"))
        return str(ip)
    except ValueError:
        pass
    if not _HOSTNAME.fullmatch(h):
        raise SSHError("invalid_config", "Host may only contain letters, digits, dots and hyphens (no spaces, no options, no commands).")
    return h.rstrip(".").lower()


def validate_port(port: object, what: str = "Port") -> int:
    try:
        p = int(str(port))
    except (TypeError, ValueError):
        raise SSHError("invalid_config", f"{what} must be a number from 1 to 65535.") from None
    if not 1 <= p <= 65535 or str(port).strip().lstrip("+") != str(p):
        raise SSHError("invalid_config", f"{what} must be a number from 1 to 65535.")
    return p


def validate_user(user: str) -> str:
    u = user or ""
    if not _USER.fullmatch(u):
        raise SSHError("invalid_config", "User must be a plain Unix user name such as root (lowercase letters, digits, _ . -).")
    return u


def validate_identity(path: Optional[str], ssh_dir: Path) -> Optional[Path]:
    """An identity file is optional (ssh-agent works too). If given it must be a regular file inside ~/.ssh."""
    if not path:
        return None
    raw = path.strip()
    if raw.startswith("-") or any(c in raw for c in "\n\r\0"):
        raise SSHError("invalid_config", "Identity file must be a path to a key inside your .ssh folder.")
    p = Path(os.path.expanduser(raw))
    if not p.is_absolute():
        p = ssh_dir / p
    try:
        rp = p.resolve(strict=True)
        root = ssh_dir.resolve(strict=True)
    except (FileNotFoundError, OSError):
        raise SSHError("invalid_config", f"Identity file not found in {ssh_dir}.") from None
    if root not in rp.parents or not rp.is_file():
        raise SSHError("invalid_config", f"Identity file must be inside {ssh_dir}.")
    if rp.suffix == ".pub":
        raise SSHError("invalid_config", "Choose the private key file, not the .pub file. The key itself never leaves this computer.")
    return rp


def known_hosts_name(host: str, port: int) -> str:
    return host if port == 22 else f"[{host}]:{port}"


def fingerprint(key_b64: str) -> str:
    raw = base64.b64decode(key_b64.encode(), validate=True)
    return "SHA256:" + base64.b64encode(hashlib.sha256(raw).digest()).decode().rstrip("=")


@dataclass(frozen=True)
class HostKey:
    key_type: str
    key_b64: str

    @property
    def fingerprint(self) -> str:
        return fingerprint(self.key_b64)

    def dump(self) -> dict:
        return {"type": self.key_type, "fingerprint": self.fingerprint}


def parse_keys(text: str, name: str) -> list[HostKey]:
    out: list[HostKey] = []
    for line in text.splitlines():
        parts = line.strip().split()
        if len(parts) < 3 or parts[0].startswith("#"):
            continue
        hosts, ktype, kb64 = parts[0], parts[1], parts[2]
        if name not in hosts.split(",") or ktype not in KEY_TYPES:
            continue
        try:
            fingerprint(kb64)
        except Exception:  # noqa: BLE001 — malformed key line
            continue
        out.append(HostKey(ktype, kb64))
    return out


class KnownHosts:
    """CINEINK Connect's own known_hosts file (separate from ~/.ssh/known_hosts, never rewritten in place)."""

    def __init__(self, path: Path):
        self.path = path

    def keys_for(self, host: str, port: int) -> list[HostKey]:
        if not self.path.exists():
            return []
        return parse_keys(self.path.read_text(encoding="utf-8"), known_hosts_name(host, port))

    def status(self, host: str, port: int, scanned: list[HostKey]) -> str:
        """match | unknown | mismatch. Mismatch: we know a key of the same type and the server shows another."""
        known = self.keys_for(host, port)
        if not known:
            return "unknown"
        by_type = {k.key_type: k.key_b64 for k in known}
        if any(k.key_type in by_type and by_type[k.key_type] != k.key_b64 for k in scanned):
            return "mismatch"
        return "match" if any(by_type.get(k.key_type) == k.key_b64 for k in scanned) else "unknown"

    def trust(self, host: str, port: int, key: HostKey) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8") as f:
            f.write(f"{known_hosts_name(host, port)} {key.key_type} {key.key_b64}\n")


Runner = Callable[[list[str], float], "subprocess.CompletedProcess[str]"]


def _run(args: list[str], timeout: float) -> "subprocess.CompletedProcess[str]":
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, shell=False, stdin=subprocess.DEVNULL)


def find_binary(name: str) -> str:
    exe = shutil.which(name)
    if not exe:
        raise SSHError("ssh_unavailable", f"OpenSSH `{name}` was not found. Install the OpenSSH client (Windows: Settings → Optional features → OpenSSH Client).")
    return exe


def scan_host_keys(host: str, port: int, runner: Runner = _run) -> list[HostKey]:
    host, port = validate_host(host), validate_port(port)
    args = [find_binary("ssh-keyscan"), "-T", "6", "-p", str(port), "-t", "ed25519,ecdsa,rsa", "--", host]
    try:
        r = runner(args, 20.0)
    except subprocess.TimeoutExpired:
        raise SSHError("network_failure", f"No SSH answer from {host}:{port} within 20 s.") from None
    keys = parse_keys(r.stdout, known_hosts_name(host, port))
    if not keys:
        raise SSHError("network_failure", f"Could not read an SSH host key from {host}:{port}. Check the host, the port and that the instance is running.")
    return keys


def build_tunnel_args(ssh: str, host: str, port: int, user: str, identity: Optional[Path], local_port: int, remote_port: int, known_hosts: Path) -> list[str]:
    """Argument list for OpenSSH. Every value here has already been validated; nothing is shell-interpreted."""
    args = [
        ssh, "-F", "none", "-N", "-T",
        "-o", "BatchMode=yes",
        "-o", "StrictHostKeyChecking=yes",
        "-o", f"UserKnownHostsFile={known_hosts}",
        "-o", "GlobalKnownHostsFile=none",
        "-o", "UpdateHostKeys=no",
        "-o", "ExitOnForwardFailure=yes",
        "-o", "ServerAliveInterval=15",
        "-o", "ServerAliveCountMax=3",
        "-o", "ConnectTimeout=15",
        "-o", "PermitLocalCommand=no",
        "-o", "ForwardAgent=no",
        "-o", "ForwardX11=no",
    ]
    if identity is not None:
        args += ["-o", "IdentitiesOnly=yes", "-i", str(identity)]
    args += ["-L", f"127.0.0.1:{local_port}:127.0.0.1:{remote_port}", "-p", str(port), "-l", user, "--", host]
    return args


def classify_ssh_error(stderr: str) -> SSHError:
    s = stderr or ""
    if "REMOTE HOST IDENTIFICATION HAS CHANGED" in s or "Host key for" in s and "has changed" in s:
        return SSHError("host_key_mismatch", "The server's host key is DIFFERENT from the one you trusted. This can mean a new instance at the same address, or an attack. Nothing was sent. Verify the new fingerprint on the instance itself before trusting it.")
    if "Host key verification failed" in s or "No ED25519 host key is known" in s or "host key is known" in s:
        return SSHError("host_key_unknown", "This host's key has not been verified yet. Check its fingerprint and trust it first.")
    if "Permission denied" in s:
        return SSHError("ssh_auth_failed", "SSH refused the login. Check the user name and that your public key is added to the instance (Vast: Account → Keys, or the instance's SSH key list).")
    if "Could not resolve hostname" in s:
        return SSHError("network_failure", "The host name could not be resolved.")
    if any(t in s for t in ("Connection refused", "timed out", "No route to host", "Network is unreachable", "Connection closed", "Connection reset")):
        return SSHError("network_failure", "Could not reach the SSH server. Check the address, the port and that the instance is running.")
    if "forwarding" in s.lower() and ("failed" in s.lower() or "refused" in s.lower()):
        return SSHError("network_failure", "SSH connected but the port forward was refused by the server.")
    return SSHError("network_failure", "SSH exited unexpectedly.")


def free_local_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def port_open(port: int, timeout: float = 0.5) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=timeout):
            return True
    except OSError:
        return False


class Tunnel:
    """A running `ssh -N -L` process. stderr is kept (bounded) to explain failures."""

    def __init__(self, args: list[str], local_port: int, popen: Callable[..., subprocess.Popen] = subprocess.Popen):
        self.args = args
        self.local_port = local_port
        self.started_at = time.time()
        self._stderr: list[str] = []
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        self.proc = popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, shell=False, creationflags=flags)
        threading.Thread(target=self._drain, daemon=True).start()

    def _drain(self) -> None:
        stream = self.proc.stderr
        if stream is None:
            return
        for line in stream:
            if len(self._stderr) < 200:
                self._stderr.append(line)

    @property
    def stderr(self) -> str:
        return "".join(self._stderr)

    @property
    def alive(self) -> bool:
        return self.proc.poll() is None

    def wait_ready(self, timeout: float = 25.0) -> None:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if not self.alive:
                time.sleep(0.1)  # let stderr drain
                raise classify_ssh_error(self.stderr)
            if port_open(self.local_port, 0.3):
                return
            time.sleep(0.2)
        self.close()
        raise SSHError("network_failure", "The SSH tunnel did not come up within 25 s.")

    def close(self) -> None:
        if self.alive:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
