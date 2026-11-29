# CINEINK — engineering instructions

AI studio: original story → consistent characters → comic → narrated motion comic.
Tagline: "From imagination to motion." Target: cineink.vercel.app. Hackathon: Vast Fall 2026 Showcase (see docs/HACKATHON_RULES.md — **entries close Sun Nov 29 2026, 11:59 PM PT**).

## Layout
- `apps/web` — Next.js (App Router, TS, Tailwind v4, Motion, Lucide, Zustand, IndexedDB via `idb`). Deployed to Vercel.
- `services/gpu` — FastAPI + PyTorch/Diffusers worker. Runs on a temporary Vast.ai instance only.
- `shared/fixtures/*.json` — canonical wire examples = source of truth for API shapes. TS mirror: `apps/web/src/lib/contracts.ts`; Python mirror: `services/gpu/app/schemas.py`. Change all three together; contract tests enforce it.
- `docs/` — details. Start with `docs/BUILD_STATE.md` for progress and next steps.

## Commands
- Web: `cd apps/web && npm run dev | npm run build | npm run lint | npm test` (Vitest) | `npm run test:e2e` (Playwright) | `npm run screens` (visual captures 360–1440, both themes) | `npm run art` (regenerate temporary SVG art).
- GPU service: `cd services/gpu && python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt && .venv/Scripts/python -m pytest`. Run: `uvicorn app.main:app --port 8000`.

## Modes (`NEXT_PUBLIC_CINEINK_MODE`)
- `demo` (public default): deterministic client-side engines + bundled pre-rendered assets. Every cached asset is labelled **"Pre-rendered on Vast.ai — cached"** with its provenance record. Never label cached output as live.
- `local`: web talks to a local FastAPI using `mock`/`cpu` providers.
- `live`: web talks to the Vast worker; requires operator token. Never exposed publicly without auth.

## Non-negotiable rules
- No paid APIs, subscriptions or templates. No code that purchases, tops up, or provisions GPUs. Instance start/stop is a manual step done by the supervising adult (docs/GPU_BUDGET.md).
- GPU budget: $5 additional. Every live job records provider, model, GPU, seconds, est. cost into the evidence log. No fabricated metrics — dashboards only show logged data or say "no data".
- No dead buttons: an unavailable feature is disabled with a reason tooltip, never a silent no-op.
- Original fictional characters only; prompt safety filter (`safety.ts` / `safety.py`) runs before any generation. Only licensed assets (record in docs/REFERENCES.md).
- Mobile, tablet and desktop must all work; verify with `npm run screens` (360/390/768/1024/1440, dark+light). Use semantic colour tokens (`canvas/fg/muted/accent/gold`), never raw hex in components — see docs/ART_DIRECTION.md.
- Preserve existing work; targeted edits; no unrelated refactors. Update `docs/BUILD_STATE.md` at the end of each work session with real test output.

## Pointers
ARCHITECTURE · ART_DIRECTION · GPU_BUDGET · QUALITY_GATES · REFERENCES · HACKATHON_RULES — all in `docs/`.
