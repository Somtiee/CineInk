"""Browser boundary: Host validation (DNS rebinding), exact Origin allowlist, preflight, content type, pairing."""
import pytest

from cineink_connect.security import PAIR_MAX_FAILURES, PairingManager, validate_origin
from conftest import ORIGIN, pair


def test_health_is_public_but_minimal(companion):
    r = companion.get("/health")
    assert r.status_code == 200
    assert r.json() == {"service": "cineink-connect", "version": r.json()["version"], "pairing": "required"}
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert r.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("host", ["evil.example:7865", "127.0.0.1:9999", "rebind.attacker.test", "", "127.0.0.1.nip.io:7865"])
def test_host_header_rejected(companion, host):
    r = companion.get("/health", headers={"host": host})
    assert r.status_code == 421
    assert "access-control-allow-origin" not in r.headers


@pytest.mark.parametrize("host", ["127.0.0.1:7865", "localhost:7865", "[::1]:7865"])
def test_loopback_hosts_accepted(companion, host):
    assert companion.get("/health", headers={"host": host}).status_code == 200


@pytest.mark.parametrize("origin", ["https://evil.example", "https://cineink.vercel.app.evil.example", "null", "http://cineink.vercel.app", "https://cineink-git-x.vercel.app"])
def test_unlisted_origins_rejected(companion, origin):
    r = companion.get("/health", headers={"origin": origin})
    assert r.status_code == 403
    assert "access-control-allow-origin" not in r.headers
    assert companion.options("/v1/status", headers={"origin": origin, "access-control-request-method": "GET"}).status_code == 403


def test_preflight_private_network(companion):
    r = companion.options("/v1/status", headers={"access-control-request-method": "GET", "access-control-request-private-network": "true"})
    assert r.status_code == 204
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert r.headers["access-control-allow-private-network"] == "true"
    assert r.headers["vary"] == "Origin"


def test_post_requires_json(companion):
    r = companion.post("/v1/pair", content="code=AAAA", headers={"content-type": "application/x-www-form-urlencoded"})
    assert r.status_code == 415


def test_sensitive_routes_need_session(companion):
    for method, path in [("get", "/v1/status"), ("get", "/v1/doctor"), ("post", "/v1/disconnect"), ("post", "/v1/worker/v1/images/render"), ("get", "/v1/capabilities")]:
        kw = {"json": {}} if method == "post" else {}
        r = getattr(companion, method)(path, **kw)
        assert r.status_code == 401, path
        assert r.json()["error"] == "auth_required"


def test_pairing_flow_and_single_use(companion):
    code = companion.app.state.pairing.current_code
    assert companion.post("/v1/pair", json={"code": "WRNG-CODE"}).json()["error"] == "pairing_failed"
    r = companion.post("/v1/pair", json={"code": code.lower()})  # case and dash insensitive
    assert r.status_code == 200
    tok = r.json()["token"]
    assert companion.get("/v1/status", headers={"authorization": f"Bearer {tok}"}).status_code == 200
    again = companion.post("/v1/pair", json={"code": code})
    assert again.status_code == 401  # code rotated after use


def test_pairing_requires_origin(companion):
    code = companion.app.state.pairing.current_code
    r = companion.post("/v1/pair", json={"code": code}, headers={"origin": ""})
    assert r.status_code in (403,)


def test_session_bound_to_origin(companion):
    auth = pair(companion)
    r = companion.get("/v1/status", headers={**auth, "origin": "http://localhost:3000"})
    assert r.status_code == 403 and r.json()["error"] == "origin_mismatch"


def test_revocation(companion):
    auth = pair(companion)
    assert companion.delete("/v1/session", headers=auth).status_code == 200
    r = companion.get("/v1/status", headers=auth)
    assert r.status_code == 401 and r.json()["error"] == "session_expired"


def test_pairing_expiry_and_rotation():
    now = [1000.0]
    shown = []
    pm = PairingManager(announce=shown.append, clock=lambda: now[0])
    code = pm.current_code
    now[0] += 301
    with pytest.raises(Exception) as e:
        pm.pair(code, ORIGIN)
    assert e.value.code == "pairing_expired"
    assert pm.current_code != code and len(shown) == 2
    code = pm.current_code
    for _ in range(PAIR_MAX_FAILURES):
        with pytest.raises(Exception):
            pm.pair("ZZZZ-ZZZZ", ORIGIN)
    assert pm.current_code != code  # rotated after too many guesses


def test_session_idle_and_absolute_expiry():
    now = [0.0]
    pm = PairingManager(announce=lambda c: None, clock=lambda: now[0])
    tok, _ = pm.pair(pm.current_code, ORIGIN)
    now[0] += 29 * 60
    pm.authenticate(f"Bearer {tok}", ORIGIN)
    now[0] += 31 * 60  # idle 31 min
    with pytest.raises(Exception) as e:
        pm.authenticate(f"Bearer {tok}", ORIGIN)
    assert e.value.code == "session_expired"
    pm.rotate()
    tok, _ = pm.pair(pm.current_code, ORIGIN)
    for _ in range(9):  # active every 29 min but past 4 h absolute
        now[0] += 29 * 60
        try:
            pm.authenticate(f"Bearer {tok}", ORIGIN)
        except Exception as e2:  # noqa: BLE001
            assert e2.code == "session_expired"
            break
    else:
        pytest.fail("session outlived its absolute lifetime")


@pytest.mark.parametrize("bad", ["*", "https://*.vercel.app", "https://x.com/path", "http://example.com", "javascript:alert(1)", "https://a b"])
def test_origin_allowlist_validation(bad):
    with pytest.raises(ValueError):
        validate_origin(bad)


def test_origin_allowlist_accepts_exact():
    assert validate_origin("https://cineink-git-feature-gpu-connect-somtiee.vercel.app") == "https://cineink-git-feature-gpu-connect-somtiee.vercel.app"
    assert validate_origin("http://localhost:3000/") == "http://localhost:3000"


def test_expired_code_is_replaced_automatically():
    now = [0.0]
    shown = []
    pm = PairingManager(announce=shown.append, clock=lambda: now[0])
    first = pm.current_code
    assert pm.rotate_if_expired() is False
    now[0] += 301
    assert pm.rotate_if_expired() is True
    assert pm.current_code != first and shown[-1] == pm.current_code
    tok, _ = pm.pair(pm.current_code, ORIGIN)  # the fresh code works without a failed attempt first
    assert tok


def test_pair_link_keeps_code_in_fragment():
    from cineink_connect.__main__ import pair_link

    link = pair_link("https://cineink.vercel.app", "ABCD-EFGH")
    assert link == "https://cineink.vercel.app/connect#pair=ABCD-EFGH"
    assert "?" not in link  # never a query string (that would reach the server)
