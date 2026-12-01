# CINEINK v0.2: GPU Connect (post-showcase release)

*Your compute. Your creative freedom.*

**Status:** released on 2026-12-01. Merged to `main` and live at https://cineink.vercel.app/connect. The worker release tag is `gpu-connect-v0.2.0` → commit `123f807`; wizard users compare against that SHA.

This release comes **after** the Vast.ai Fall 2026 Showcase and is not part of the entry. The submitted build is preserved at tag `showcase-submission-2026-11-29` (`c5e7b88`).

## New
- **GPU Connect** (`/connect`, in the main navigation):
  - an optional onboarding page with *Continue without a GPU* listed first;
  - guided wizards for a local NVIDIA GPU, your own Vast.ai instance, and your own SSH server;
  - a dashboard of real worker telemetry, per-feature readiness, session usage, limits and history, with cancel, disconnect and unpair.
- **CINEINK Connect companion** (`services/connect`, Python): a loopback-only bridge between the Studio and your worker. It handles:
  - pairing codes and session handling;
  - managed or attached local workers;
  - SSH tunnels with strict host-key verification;
  - capability negotiation;
  - an allowlisted job proxy;
  - per-session limits and estimated budgets;
  - redaction.
- **Capability-aware Studio**:
  - when connected, renders, consistency scoring and LLM direction go to **your** worker, but only for the features it can really run;
  - everything else stays on the labelled in-browser engines;
  - results are imported into your project, so they survive disconnecting;
  - contextual "Connect your own GPU (optional)" hints sit next to AI controls;
  - a compute row in Project settings;
  - a GPU badge in the header.
- **Upload your own artwork** to any panel (PNG, JPEG or WebP). It is re-encoded and downscaled on your device, and labelled "Your artwork · uploaded". No GPU needed.
- **Worker 0.2.0**:
  - `GET /v1/system` reports nvidia-smi, PyTorch CUDA, disk and cached-weight telemetry;
  - `POST /v1/assets/upload` stores validated images to use as references;
  - a parent-process watchdog stops managed workers if the companion dies.

## Unchanged
- The GPU-free public experience, demo mode, cached Vast.ai renders and the evidence page.
- The `/api/live` operator proxy (it still returns 503 without configuration).
- The worker's budget guard, rate limits, concurrency, timeouts, cancellation and emergency stop.

## Verification
**Automated tests:**
- Companion: 112 pytest tests. They cover security, SSH, pairing, isolation and failures, and include real-process tests in which a real companion starts a real worker and kills it.
- Worker: 65 passed, 1 skipped.
- Web unit: `npm test`.
- Playwright: smoke and GPU Connect, at 375, 768 and 1280 px.
- Live Playwright run: real companion plus a real mock-provider worker, all the way from pairing to render, import and disconnect.
- Visual screens: 360–1440 px in both themes.

Exact results are in `docs/BUILD_STATE.md`.

**Verified live on 2026-12-01:** a real GPU (a Vast.ai RTX 3090 Ti) and the public site in real Chrome; see the release history. **Not verified:** Firefox, Safari, Linux as the *companion* OS, and AMD or Apple GPUs (not supported).

The screenshots in `artifacts/gpu-connect-launch/` are labelled where they show a mock worker.

## v0.3.0: Direct HTTPS (2026-12-01)
- **Main Vast.ai path:** rent, run one command on the instance, click the link. Nothing to install on your PC, and it works in any modern browser, because nothing touches localhost.
- **Under the hood:** the worker sits behind a pinned, checksum-verified `cloudflared` quick tunnel. The key travels in the link fragment, the page always confirms before connecting, and the worker allows only the CineInk origin.
- **Companion/SSH:** kept as the Advanced path, and still the way to use a local GPU.
- **Live test, Direct HTTPS (2026-12-01): passed.** The owner rented 2× RTX 3090 on Vast.ai and ran the two documented commands in the instance's web terminal. The release clone matched `bfc2475`. The printed link connected from the owner's own Chrome 136, the same browser that had crashed on the localhost companion path. The dashboard showed "2× NVIDIA GeForce RTX 3090", and a real SDXL render took 8.4 s on the GPU. Evidence is in `artifacts/gpu-connect-launch/vast-direct-test/`.
- **Tutorial video (re-recorded for this flow):** `artifacts/gpu-connect-launch/cineink-gpu-connect-tutorial-1080p.mp4` (30 s). The worker address is masked on screen and the key never appears.
- **Tests:**
  - unit tests for link parsing, the direct backend and TS/Python capability parity;
  - browser tests against a real cross-origin worker process: connect, render, disconnect, plus CORS refusal and wrong-key refusal.

## Release history
- **2026-11-30:** branch `feature/gpu-connect` pushed; Vercel preview built.
- **2026-12-01:** merged to `main` with the owner's approval (fast-forward to `123f807`); production redeployed. Checked on production: every page returns 200, `/connect` serves the onboarding, and the operator live proxy still returns 503.
- **2026-12-01:** tagged `gpu-connect-v0.2.0` → `123f807`.
- **2026-12-01: live GPU test passed** on an RTX 3090 Ti (24 GB, driver 595.112.07, CUDA 13.2) that the owner rented on Vast.ai. CineInk never touched the account. Evidence: `artifacts/gpu-connect-launch/vast-live-test/` (worker `evidence.jsonl`, nvidia-smi, the rendered panel).
  - **Install:** cloned the pinned tag on the instance (SHA matched) and installed the worker: PyTorch 2.15.0+cu132, 66 worker tests passing on the instance. The model weights took 2.5 min to download at about 54 MB/s.
  - **Companion:** scanned the host key, which matched `ssh-keygen -lf` on the instance for all 3 key types. Then trusted the key, opened the SSH tunnel and passed the authenticated health check. Telemetry was read live: VRAM, driver, CUDA, cached weights.
  - **Real chrome:** the owner's real Chrome on https://cineink.vercel.app paired with the companion, so the public HTTPS site reaching the loopback companion is verified. The header showed "GPU · RTX 3090 TI".
  - **Jobs:** 5 GPU jobs, 0 failed, **49.3 s of active GPU time**: 1 warm-up (13.5 s, 8.7 GB VRAM), 3 SDXL 1344×768 28-step renders at 8.6–9.1 s each (≈14.7 GB peak), 1 OpenCLIP score (9.4 s).
  - **Studio:** a render from the Studio arrived labelled "Live · GPU · NVIDIA GeForce RTX 3090 Ti".
  - **Rental:** about 62 minutes in total. Cost is within the owner's $1 test budget; the exact amount is on the owner's Vast bill.
  - **Bugs it found, fixed:**
    - v0.2.1: `install_worker.sh` had CRLF line endings, which broke bash on Linux.
    - v0.2.2: `.env.example` also had CRLF line endings, which put `
` into every value. The worker config now strips it too.
- **2026-12-01: v0.2.2.**
  - One-click pairing: the companion opens `/connect#pair=CODE`; the fragment never reaches any server, and the page strips it from the address bar.
  - Codes refresh automatically when they expire.
  - The wizard jumps to the dashboard when a GPU is already connected.
  - Tutorial video: `artifacts/gpu-connect-launch/cineink-gpu-connect-tutorial-1080p.mp4` (29.5 s, the real flow, with the waits sped up and labelled).
