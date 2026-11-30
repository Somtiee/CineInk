"""SSH: structured-input validation, injection resistance, argument building, host-key policy."""
import base64
import os
import shutil
import subprocess

import pytest

from cineink_connect import app as app_mod
from cineink_connect.sshtunnel import (
    HostKey, KnownHosts, SSHError, build_tunnel_args, classify_ssh_error, fingerprint, validate_host,
    validate_identity, validate_port, validate_user,
)
from conftest import pair

KEY_A = base64.b64encode(b"\x00\x00\x00\x0bssh-ed25519" + b"A" * 36).decode()
KEY_B = base64.b64encode(b"\x00\x00\x00\x0bssh-ed25519" + b"B" * 36).decode()

BAD_HOSTS = [
    "example.com; rm -rf ~", "$(whoami).example.com", "`id`", "-oProxyCommand=calc.exe", "host name", "a|b", "a&&b",
    "evil.com -o ProxyCommand=sh", "user@host", "host:22", "", "-", "a\nb", "ssh://host", "../etc/passwd", "%0a", "host'", 'host"',
]


@pytest.mark.parametrize("h", BAD_HOSTS)
def test_bad_hosts_rejected(h):
    with pytest.raises(SSHError) as e:
        validate_host(h)
    assert e.value.code == "invalid_config"


@pytest.mark.parametrize("h,out", [("ssh4.vast.ai", "ssh4.vast.ai"), ("203.0.113.9", "203.0.113.9"), ("2001:db8::1", "2001:db8::1"), ("[2001:db8::1]", "2001:db8::1"), ("My-Box.local.", "my-box.local")])
def test_good_hosts(h, out):
    assert validate_host(h) == out


@pytest.mark.parametrize("u", ["root -o x", "-oProxyCommand=x", "Root", "a;b", "$(id)", "", "x" * 40, "root\n"])
def test_bad_users(u):
    with pytest.raises(SSHError):
        validate_user(u)


@pytest.mark.parametrize("p", ["0", "65536", "-1", "22; ls", "2 2", "", None, "0x16", "22.0"])
def test_bad_ports(p):
    with pytest.raises(SSHError):
        validate_port(p)


def test_identity_must_live_in_ssh_dir(tmp_path):
    ssh = tmp_path / ".ssh"
    ssh.mkdir()
    (ssh / "id_ed25519").write_text("k")
    (ssh / "id_ed25519.pub").write_text("k")
    outside = tmp_path / "secret"
    outside.write_text("k")
    assert validate_identity("id_ed25519", ssh) == (ssh / "id_ed25519").resolve()
    assert validate_identity(None, ssh) is None
    for bad in [str(outside), "../secret", "-oProxyCommand=x", "id_ed25519.pub", "missing"]:
        with pytest.raises(SSHError):
            validate_identity(bad, ssh)


def test_tunnel_args_are_an_argv_with_strict_host_keys(tmp_path):
    args = build_tunnel_args("ssh", "ssh4.vast.ai", 41022, "root", None, 50001, 8000, tmp_path / "kh")
    assert isinstance(args, list) and all(isinstance(a, str) for a in args)
    assert args[-2:] == ["--", "ssh4.vast.ai"]
    joined = " ".join(args)
    for need in ["StrictHostKeyChecking=yes", "BatchMode=yes", "-F none", "UpdateHostKeys=no", "ForwardAgent=no", "PermitLocalCommand=no", "127.0.0.1:50001:127.0.0.1:8000"]:
        assert need in joined
    assert "StrictHostKeyChecking=no" not in joined and "accept-new" not in joined


@pytest.mark.skipif(not shutil.which("ssh"), reason="OpenSSH not installed")
def test_openssh_accepts_our_arguments(tmp_path):
    """`ssh -G` parses every option and prints the resolved config without connecting."""
    args = build_tunnel_args(shutil.which("ssh"), "ssh4.vast.ai", 41022, "root", None, 50001, 8000, tmp_path / "kh")
    r = subprocess.run([args[0], "-G", *args[1:]], capture_output=True, text=True, timeout=20)
    assert r.returncode == 0, r.stderr
    out = r.stdout.lower()
    assert "stricthostkeychecking true" in out
    assert "batchmode yes" in out
    assert "updatehostkeys false" in out or "updatehostkeys no" in out
    assert "proxycommand" not in out or "proxycommand none" in out


def test_known_hosts_policy(tmp_path):
    kh = KnownHosts(tmp_path / "kh")
    a, b = HostKey("ssh-ed25519", KEY_A), HostKey("ssh-ed25519", KEY_B)
    assert kh.status("h.example", 2222, [a]) == "unknown"
    kh.trust("h.example", 2222, a)
    assert kh.status("h.example", 2222, [a]) == "match"
    assert kh.status("h.example", 2222, [b]) == "mismatch"
    assert kh.status("h.example", 22, [a]) == "unknown"  # port is part of identity
    assert "[h.example]:2222 ssh-ed25519" in (tmp_path / "kh").read_text()
    assert fingerprint(KEY_A).startswith("SHA256:") and len(fingerprint(KEY_A)) == 50


@pytest.mark.parametrize("stderr,code", [
    ("@@@ WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED! @@@\nHost key verification failed.", "host_key_mismatch"),
    ("No ED25519 host key is known for x and you have requested strict checking.\nHost key verification failed.", "host_key_unknown"),
    ("root@1.2.3.4: Permission denied (publickey).", "ssh_auth_failed"),
    ("ssh: connect to host 1.2.3.4 port 22: Connection refused", "network_failure"),
    ("ssh: Could not resolve hostname nope: Name or service not known", "network_failure"),
])
def test_ssh_error_classification(stderr, code):
    assert classify_ssh_error(stderr).code == code


@pytest.fixture
def fake_scan(monkeypatch):
    offered = {"keys": [HostKey("ssh-ed25519", KEY_A)]}
    monkeypatch.setattr(app_mod, "scan_host_keys", lambda host, port: offered["keys"])
    return offered


def test_trust_flow_requires_confirmation_and_exact_fingerprint(companion, fake_scan):
    auth = pair(companion)
    s = companion.post("/v1/ssh/scan", json={"host": "ssh4.vast.ai", "port": 41022}, headers=auth).json()
    assert s["known"] == "unknown" and s["keys"][0]["fingerprint"] == fingerprint(KEY_A)
    fp = s["keys"][0]["fingerprint"]
    r = companion.post("/v1/ssh/trust", json={"host": "ssh4.vast.ai", "port": 41022, "fingerprint": fp}, headers=auth)
    assert r.status_code == 400 and r.json()["error"] == "confirmation_required"
    r = companion.post("/v1/ssh/trust", json={"host": "ssh4.vast.ai", "port": 41022, "fingerprint": fingerprint(KEY_B), "confirmed": True}, headers=auth)
    assert r.status_code == 409 and r.json()["error"] == "host_key_mismatch"
    r = companion.post("/v1/ssh/trust", json={"host": "ssh4.vast.ai", "port": 41022, "fingerprint": fp, "confirmed": True}, headers=auth)
    assert r.status_code == 200
    assert companion.post("/v1/ssh/scan", json={"host": "ssh4.vast.ai", "port": 41022}, headers=auth).json()["known"] == "match"


def test_changed_host_key_is_never_auto_trusted(companion, fake_scan):
    auth = pair(companion)
    fp = fingerprint(KEY_A)
    companion.post("/v1/ssh/trust", json={"host": "h.example", "port": 22, "fingerprint": fp, "confirmed": True}, headers=auth)
    fake_scan["keys"] = [HostKey("ssh-ed25519", KEY_B)]
    s = companion.post("/v1/ssh/scan", json={"host": "h.example", "port": 22}, headers=auth).json()
    assert s["known"] == "mismatch"
    r = companion.post("/v1/ssh/trust", json={"host": "h.example", "port": 22, "fingerprint": fingerprint(KEY_B), "confirmed": True}, headers=auth)
    assert r.status_code == 409 and r.json()["error"] == "host_key_mismatch"
    assert "ssh-keygen -R" in r.json()["detail"]
    kh = (companion.app.state.known.path).read_text()
    assert KEY_A in kh and KEY_B not in kh


def test_connect_ssh_rejects_injection_and_unknown_hosts(companion, monkeypatch):
    auth = pair(companion)
    spawned = []
    monkeypatch.setattr(app_mod, "Tunnel", lambda *a, **k: spawned.append(a))
    base = {"provider": "vast", "host": "ssh4.vast.ai", "port": 41022, "user": "root", "remotePort": 8000, "workerToken": "x" * 32, "confirmed": True}
    for patch in [{"host": "ssh4.vast.ai -oProxyCommand=calc"}, {"user": "root;id"}, {"port": "22 -R"}, {"identityFile": "-oProxyCommand=x"},
                  {"workerToken": "short"}, {"workerToken": "has space " * 4}, {"provider": "shell"}, {"confirmed": False}, {"remotePort": 0}]:
        r = companion.post("/v1/connect/ssh", json={**base, **patch}, headers=auth)
        assert r.status_code in (400, 409), (patch, r.text)
    r = companion.post("/v1/connect/ssh", json=base, headers=auth)
    assert r.status_code == 409 and r.json()["error"] == "host_key_unknown"
    assert spawned == []  # nothing was ever executed


def test_no_shell_anywhere():
    src = "".join(open(os.path.join(os.path.dirname(app_mod.__file__), f), encoding="utf-8").read() for f in os.listdir(os.path.dirname(app_mod.__file__)) if f.endswith(".py"))
    assert "shell=True" not in src and "os.system" not in src and "os.popen" not in src
