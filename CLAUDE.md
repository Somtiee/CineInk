# CINEINK — engineering instructions

AI studio: original story → consistent characters → comic → narrated motion comic.
Tagline: "From imagination to motion." Target: cineink.vercel.app. Hackathon: Vast Fall 2026 Showcase (see docs/HACKATHON_RULES.md — **entries close Sun Nov 29 2026, 11:59 PM PT**).

## Layout
- `apps/web` — Next.js (App Router, TS, Tailwind v4, Motion, Lucide, Zustand, IndexedDB via `idb`). Deployed to Vercel.
- `services/gpu` — FastAPI + PyTorch/Diffusers worker. Showcase: a temporary Vast.ai instance. GPU Connect: the user's own GPU (local, their own Vast.ai instance, or their own server).
- `services/connect` — **CINEINK Connect** companion (post-showcase, GPU Connect). Python/FastAPI, loopback only; pairs browser tabs, runs/attaches the worker, SSH tunnels with strict host keys. Security model: docs/GPU_CONNECT_SECURITY.md.
- `shared/fixtures/*.json` — canonical wire examples = source of truth for API shapes. TS mirror: `apps/web/src/lib/contracts.ts`; Python mirror: `services/gpu/app/schemas.py`. Change all three together; contract tests enforce it.
- `docs/` — details. Start with `docs/BUILD_STATE.md` for progress and next steps.

## Commands
- Web: `cd apps/web && npm run dev | npm run build | npm run lint | npm test` (Vitest) | `npm run test:e2e` (Playwright) | `npm run screens` (visual captures 360–1440, both themes) | `npm run art` (regenerate temporary SVG art).
- GPU service: `cd services/gpu && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt && .venv/Scripts/python -m pytest`. Run: `uvicorn app.main:app --port 8000`.
- Companion: `cd services/connect && ../gpu/.venv/Scripts/python -m pytest` (needs fastapi/uvicorn/httpx). Run: `python -m cineink_connect [--allow-origin URL] [--worker-providers mock]`; `doctor` checks the machine.
- GPU Connect live e2e (real companion + mock worker, writes artifacts/gpu-connect-launch/): `cd apps/web && npx playwright test -c playwright.connect.config.ts` (port 7865 must be free).

## Modes (`NEXT_PUBLIC_CINEINK_MODE`)
- `demo` (public default): deterministic client-side engines + bundled pre-rendered assets. Every cached asset is labelled **"Pre-rendered on Vast.ai — cached"** with its provenance record. Never label cached output as live.
- `local`: web talks to a local FastAPI using `mock`/`cpu` providers.
- `live`: web talks to the Vast worker; requires operator token. Never exposed publicly without auth.
- **GPU Connect** (any mode = demo, opt-in): after the user pairs CINEINK Connect and an authenticated health check passes, `getProvider("demo")` routes ready features to *their* worker via 127.0.0.1 (`lib/providers/connect.ts`); everything else stays on the labelled browser engines. Never routes public users to the owner's GPU, never through Vercel. Pairing token is in memory only.

## Non-negotiable rules
- No paid APIs, subscriptions or templates. No code that purchases, tops up, or provisions GPUs. Instance start/stop is a manual step done by the supervising adult (docs/GPU_BUDGET.md).
- GPU budget: $5 additional. Every live job records provider, model, GPU, seconds, est. cost into the evidence log. No fabricated metrics — dashboards only show logged data or say "no data".
- No dead buttons: an unavailable feature is disabled with a reason tooltip, never a silent no-op.
- Original fictional characters only; prompt safety filter (`safety.ts` / `safety.py`) runs before any generation. Only licensed assets (record in docs/REFERENCES.md).
- Mobile, tablet and desktop must all work; verify with `npm run screens` (360/390/768/1024/1440, dark+light). Use semantic colour tokens (`canvas/fg/muted/accent/gold`), never raw hex in components — see docs/ART_DIRECTION.md.
- Preserve existing work; targeted edits; no unrelated refactors. Update `docs/BUILD_STATE.md` at the end of each work session with real test output.

## Showcase preservation
The submitted build is tag `showcase-submission-2026-11-29` (c5e7b88), deployed from `main`. Post-showcase work lives on branches; never move that tag, never present GPU Connect as part of the entry, and merge to `main` (= production redeploy) only with the owner's approval. See docs/SHOWCASE_ARCHIVE.md.

## GPU Connect rules
- GPU is optional: never gate project creation, editing, upload, voice or export on a connection. "Connected" only after an authenticated worker health check.
- No code that creates provider accounts, buys credits, rents/stops/destroys instances or changes billing. Disconnect ≠ stopping a rented GPU — say so.
- SSH: structured validated fields, argv only (no shell), `StrictHostKeyChecking=yes`, never auto-replace a changed host key.
- Telemetry only as read from the worker; costs are user-supplied $/h estimates, labelled, never a "cap".

## Pointers
ARCHITECTURE · ART_DIRECTION · GPU_BUDGET · QUALITY_GATES · REFERENCES · HACKATHON_RULES · GPU_CONNECT (+ _SECURITY, _COMPATIBILITY, _TROUBLESHOOTING) · SHOWCASE_ARCHIVE — all in `docs/`.
