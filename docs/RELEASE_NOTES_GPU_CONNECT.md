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

**Not verified:**
- a real GPU (this machine has none);
- a real Vast.ai instance or SSH server (no rental was made);
- the public HTTPS site reaching the companion in Chrome, Firefox or Safari.

The screenshots in `artifacts/gpu-connect-launch/` are labelled where they show a mock worker.

## Release history
- **2026-11-30:** branch `feature/gpu-connect` pushed; Vercel preview built.
- **2026-12-01:** merged to `main` with the owner's approval (fast-forward to `123f807`); production redeployed. Checked on production: every page returns 200, `/connect` serves the onboarding, and the operator live proxy still returns 503.
- **2026-12-01:** tagged `gpu-connect-v0.2.0` → `123f807`.
- **Live GPU test:** a Vast.ai RTX 3090 test, rented by the owner, is pending. Results will be added here.
