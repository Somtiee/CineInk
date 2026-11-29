# AGENTS.md

Instructions for any coding agent (Claude Code, Codex, etc.) working on CINEINK.

1. Read `CLAUDE.md` (rules + commands) and `docs/BUILD_STATE.md` (what exists, what's next). Do not re-read the whole repo.
2. API shapes: canonical examples in `shared/fixtures/`. Mirrors: `apps/web/src/lib/contracts.ts`, `services/gpu/app/schemas.py`. Update all three plus `shared/fixtures/` in one change.
3. New generation capability = new provider implementing the interface in `apps/web/src/lib/providers/types.ts` (web) or `services/gpu/app/providers/base.py` (GPU). Never call a model directly from a route or component.
4. Never add code that spends money: no Vast API calls that create/start instances, no paid model APIs.
5. Demo assets must carry a provenance record (`shared/fixtures/provenance.example.json` shape). If an asset was not actually generated on a GPU, its provenance says so.
6. Before finishing: run web `npm run lint && npm test && npm run build`, GPU `pytest`; paste real results into `docs/BUILD_STATE.md`.
7. Quality bars: `docs/QUALITY_GATES.md`. Visual language: `docs/ART_DIRECTION.md`.
