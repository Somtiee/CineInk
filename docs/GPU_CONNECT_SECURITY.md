# GPU Connect: security model

**Scope:** CINEINK Connect (`services/connect/cineink_connect`), the worker additions (`/v1/system`, `/v1/assets/upload`, parent watchdog) and the browser client (`apps/web/src/lib/connect`). The tests named in each section are in `services/connect/tests` and `apps/web/src/lib/connect/connect.test.ts`.

## Threats considered
1. **A malicious website reaching the companion.** Any page can `fetch("http://127.0.0.1:7865")`.
2. **DNS rebinding.** A hostile name that resolves to 127.0.0.1, which makes the page same-origin with the companion.
3. **CSRF**, by simple form posts or `text/plain` bodies.
4. **Another local user or process,** or another browser tab, abusing a session.
5. **Command injection** through SSH fields, or **SSRF** through the worker.
6. **A man-in-the-middle** on the SSH connection: a changed or impostor host.
7. **Secret leakage**, in responses, logs, browser storage or to Vercel.
8. **Runaway cost**, from jobs left running or a forgotten instance.

## Controls

### Network binding and browser boundary
- **Loopback only.** Uvicorn binds `127.0.0.1`, hard-coded, with no flag to change it. The managed worker also binds `127.0.0.1`. On remote machines the documented worker command binds `127.0.0.1`, so only the SSH forward reaches it.
- **Exact Host check** against `127.0.0.1:<port>`, `localhost:<port>` and `[::1]:<port>`. Anything else gets **421**, which defeats DNS rebinding. *Test:* `test_host_header_rejected`.
- **Exact Origin allowlist.**
  - Defaults: `https://cineink.vercel.app`, `http://localhost:3000` and `http://127.0.0.1:3000`.
  - Extra origins only through `--allow-origin`, as https or loopback, with no wildcards and no paths.
  - A request with a non-listed Origin gets **403** with no CORS headers.
  - *Tests:* `test_unlisted_origins_rejected`, `test_origin_allowlist_validation`.
- **CORS is not authentication.** CORS headers only echo an allowed origin, and every sensitive route also requires a session token.
- **Preflight** answers `Access-Control-Allow-Private-Network: true` only for allowed origins. This respects Chrome's Private/Local Network Access; nothing is bypassed.
- **CSRF**: POST bodies must be `application/json` (otherwise **415**), which forces a preflight. Tokens travel in the `Authorization` header and never in cookies (`credentials: "omit"`).

### Pairing and sessions
- **Pairing**: the code is printed in the companion's terminal only and never served over HTTP.
  - 8 characters from a 32-character alphabet, compared in constant time.
  - **5-minute life, single use,** and rotated after 5 wrong guesses.
  - Pairing needs an allowed Origin.
  - *Tests:* `test_pairing_flow_and_single_use` and `test_pairing_expiry_and_rotation`.
- **Sessions**:
  - a 256-bit random token, stored in the companion **as a SHA-256 hash**;
  - expiry: **30 minutes idle, 4 hours absolute**;
  - **bound to the pairing Origin**;
  - revocable (`DELETE /v1/session`); stopping the companion ends all of them.
  - *Tests:* `test_session_idle_and_absolute_expiry`, `test_session_bound_to_origin`, `test_revocation`.
- **Browser storage**: the token is held in a module variable and in Zustand **without persistence**, so a reload ends the pairing. *Test:* "never writes the pairing token to browser storage".
- **Cross-session isolation**:
  - each session sees only the worker assets it created or uploaded, and its own history;
  - referencing another session's `/assets/…` in a job body is refused (**403**).
  - *Test:* `test_cross_session_isolation`.

### Worker access
- **Allowlisted proxy**: only `story/direct`, `images/render`, `consistency/score`, `voice/synthesize`, `motion/render`, `assets/upload`, the owned `assets/<name>`, `evidence`, `system` and `jobs/cancel`.
  - Worker admin routes (emergency stop/enable, warmup) are **not** reachable from the browser.
  - *Test:* `test_only_allowlisted_worker_routes`.
- **No SSRF**:
  - the companion only ever contacts `127.0.0.1:<port>`;
  - the worker still accepts only its own `/assets/` URLs;
  - uploads are decoded and re-encoded by Pillow as PNG (PNG, JPEG or WebP only; ≤ 4096 px; ≤ 12 MB), and SVG and HTML are refused.
  - *Test:* `test_upload_rejects_non_images`.
- **Executables are never chosen by the browser.** The managed worker path is fixed by the CLI `--worker-dir`, and the browser can only ask to start that one. *Test:* `test_managed_worker_needs_configured_folder`.
- **"Connected" only after authentication**: `/health` must identify a CINEINK worker, then `/v1/capabilities` must succeed **with the token**. A wrong token never shows as connected. *Tests:* `test_wrong_worker_token_is_auth_failure` and `test_not_a_cineink_worker`, plus the e2e "failed health check is never shown as connected".

### SSH
- **Structured fields only:**
  - host: a hostname or IP, no leading `-`, no whitespace or shell characters;
  - user: a POSIX name;
  - ports: 1–65535;
  - identity file: must resolve to a regular file **inside `~/.ssh`** and must not be a `.pub`.
  - *Tests:* `test_bad_hosts_rejected`, `test_bad_users`, `test_bad_ports` and `test_identity_must_live_in_ssh_dir`.
- **Pasted commands**: in the web form, a pasted `ssh …` line is only *read* for host, port and user. Everything else is shown as "ignored". Nothing is executed.
- **OpenSSH invocation:**
  - an argument list with `shell=False` and `--` before the host;
  - `-F none`, so no config file can inject `ProxyCommand` or `LocalCommand`;
  - `BatchMode=yes`, so there are no password prompts;
  - also `PermitLocalCommand=no`, `ForwardAgent=no` and `ForwardX11=no`;
  - the only forward is `127.0.0.1:<rand> → 127.0.0.1:<worker port>`.
  - *Tests:* `test_tunnel_args_are_an_argv_with_strict_host_keys`, `test_openssh_accepts_our_arguments` (validated by the real `ssh -G`), `test_no_shell_anywhere` and `test_connect_ssh_rejects_injection_and_unknown_hosts`.
- **Host keys:**
  - checked with `StrictHostKeyChecking=yes` against CINEINK Connect's own `known_hosts`, with `UpdateHostKeys=no` and `GlobalKnownHostsFile=none`;
  - a key is added only after the user confirms its SHA-256 fingerprint, checked on the machine itself;
  - the companion re-scans and only stores the exact confirmed key;
  - **a changed key is never replaced**: the API refuses, and the user must remove the old entry by hand with `ssh-keygen -R`;
  - SSH's "REMOTE HOST IDENTIFICATION HAS CHANGED" maps to `host_key_mismatch`.
  - *Tests:* `test_trust_flow_requires_confirmation_and_exact_fingerprint` and `test_changed_host_key_is_never_auto_trusted`, plus the e2e "changed host key stops the connection".
- **Known limitation:** the first fingerprint comes from `ssh-keyscan`, so first-contact security depends on the user comparing it out of band, on the instance's own console. The UI makes that a required step, but it cannot verify that the user really compared.

### Secrets
- **Never uploaded**: private keys, SSH-agent sockets, passwords and provider API keys are never read or sent. The companion passes only the identity file *path* to OpenSSH.
- **The worker token** lives in companion memory, is used only as a header to the loopback worker, and is never returned. *Test:* `test_connect_negotiate_render_and_import` asserts it never appears in any response.
- **Redaction**: a `Redactor` scrubs known secrets, `Bearer …`, `token=`/`password=`-style values and PEM private keys from error messages and from logs (a logging filter). *Test:* `test_redactor`.
- **No path through Vercel**: Vercel never sees GPU Connect traffic. The public `/api/live` proxy is unchanged and still returns 503 without operator configuration.

### Cost and resources
- **Per-session limits**:
  - a generation limit (default 200; **429**);
  - an optional estimated budget (**402**), clearly labelled as an estimate and not a provider cap.
- **The worker's own guards still apply**: budget, hourly rate, concurrency, timeouts, cancellation and emergency stop.
- **Disconnect** cancels a running job first, closes the tunnel and stops a managed worker.
- **Parent watchdog**: a managed worker exits within about 3 s if the companion is killed. *Test:* `test_managed_worker_exits_when_companion_is_killed`.
- **No billing actions**: there is no purchasing, renewal, auto-billing, instance start/stop or destruction anywhere in the code.

## Direct HTTPS mode (v0.3)
**How it works:**
- The browser calls the user's worker at a public HTTPS address (a Cloudflare quick tunnel).
- The worker still binds `127.0.0.1`; only the tunnel exposes it.
- No CineInk server is involved, and no localhost access is needed.

**Controls:**
- **Authentication.** Every route except `/health` requires the worker key: 256 random bits from `secrets.token_urlsafe(32)`, compared in constant time. `start_direct.sh` refuses to run with `CINEINK_ALLOW_NO_AUTH=1`.
- **CORS.** `start_direct.sh` sets `CINEINK_CORS_ORIGINS` to exactly `CINEINK_SITE` (default `https://cineink.vercel.app`). Other sites' pages can't read responses, and CORS is not treated as authentication. *E2E test:* "a worker that doesn't allow this site is refused".
- **The key in the link.**
  - It's carried in the URL **fragment**, which browsers never send to servers.
  - The page strips it from the address bar before doing anything.
  - It's held only in the tab's memory and sent only to that worker, never to `/health`.
  - *Unit test:* "key never sent to /health".
- **No auto-connect.** A Connect link always shows a confirmation naming the worker host. This stops a link from someone else silently pointing a user's Studio, prompts and references at *their* worker. *E2E test:* "Connect link: confirm…".
- **Link validation.** Links are https only (plain http only for localhost development), with no path, credentials or extra parameters, and a strong key (32–128 URL-safe characters). *Unit tests:* "Connect link parsing".
- **Supply chain.** `cloudflared` is pinned to release 2026.11.2 and verified against the SHA-256 published with the GitHub release before it runs. There's no curl-to-shell.
- **Limits.**
  - Per-tab generation limits and estimated budgets are enforced in the browser, so a modified client could skip them.
  - The **worker's own** limits still apply: `CINEINK_BUDGET_USD`, the hourly job limit, concurrency, the job timeout, cancel and the kill switch.
- **Residual risk.**
  - The worker is reachable from the internet while the tunnel runs. Anyone who learns the link can use the GPU until `stop_direct.sh` runs or the instance is destroyed.
  - Quick-tunnel hostnames are random but not secret once shared.
  - `/health` is public and reveals only that a CINEINK worker exists.

## Known limitations
- The companion runs as your OS user. Other processes running as **your user** can read its memory, or the `known_hosts` file. This is normal for local tools and outside the threat model.
- Any local process can reach `127.0.0.1:7865`, but without a pairing code (printed only in the terminal) it can't get a session.
- **Not browser-tested from the public HTTPS site yet:** a page on `https://cineink.vercel.app` calling `http://127.0.0.1` relies on the browser treating loopback as potentially trustworthy, plus Chrome's Local Network Access prompt. See `GPU_CONNECT_COMPATIBILITY.md`.
- **Not tested against a real GPU, Vast.ai instance or SSH server** in this release (no GPU, no rental, no remote host was used). SSH arguments are validated with `ssh -G`; tunnels and host-key handling are tested with structured fakes.
