# CINEINK v0.2: GPU Connect (post-showcase preview)

*Your compute. Your creative freedom.*

**Status:** preview on branch `feature/gpu-connect`. Not merged, not deployed to production. This release comes after the Vast.ai Fall 2026 Showcase. The showcase entry is unchanged at tag `showcase-submission-2026-11-29` and at https://cineink.vercel.app.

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

## Release checklist (needs owner approval)
1. Review the branch and push it, which creates a Vercel **preview** deployment.
2. Start the companion with `--allow-origin <preview URL>` and test the preview in Chrome with a local GPU, if available.
3. Optional and billed: a short Vast.ai test, rented by the owner. GPU Connect itself never rents.
4. Tag `gpu-connect-v0.2.0` and record its commit SHA here. Wizard users compare against that SHA.
5. Merge to `main` only with approval. A merge redeploys https://cineink.vercel.app.
