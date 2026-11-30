# Architecture

```
 Browser (Vercel: apps/web)                         Vast.ai instance (services/gpu)
 ┌───────────────────────────────────────┐          ┌─────────────────────────────────┐
 │ Studio UI (Next.js App Router)        │          │ FastAPI  (bearer-token auth)    │
 │  Zustand store ⇄ IndexedDB (projects) │          │  budget guard + evidence log    │
 │  engines/ (deterministic, in-browser) │          │  providers/                     │
 │   storyDirector  artDirector          │          │   mock (CPU, tests)             │
 │   storyboard     consistency(palette) │          │   diffusers: SDXL + IP-Adapter  │
 │   motion (canvas) voice (WebSpeech)   │          │   openclip: consistency score   │
 │  providers/ demo | local | live ──────┼─ /api/live/* (Next route, operator key) ──► │
 └───────────────────────────────────────┘          │   llm: small instruct model     │
                                                    │   kokoro: TTS   ffmpeg: motion  │
                                                    └─────────────────────────────────┘
```

## Modes
| Mode | Who | Generation path | Labels |
|---|---|---|---|
| demo | public visitors | browser engines + bundled assets in `apps/web/public/demo/` with provenance | "Draft frame (procedural)", "Pre-rendered on Vast.ai — cached" |
| local | developer | `NEXT_PUBLIC_GPU_URL=http://localhost:8000`, mock/cpu providers | "Local · mock" |
| live | supervising operator | `/api/live/*` server proxy → Vast worker; requires `OPERATOR_KEY` cookie | "Live · <gpu> · <model>" |

The public site never holds the worker token. `/api/live/*` forwards only when the request carries the operator key; otherwise 401. The worker independently requires `CINEINK_WORKER_TOKEN`.

## Pipeline (one production = 4–6 scenes)
1. **Story Director** — text → `Screenplay` (scenes, panels, shots, dialogue). Demo: rule-based parser (`engines/storyDirector.ts`). Live: worker `POST /v1/story/direct` (small instruct LLM, JSON-constrained), validated with zod, falls back to demo engine on invalid output.
2. **Character DNA** — structured traits, palette, seed, voice. Anchor image (live) feeds IP-Adapter.
3. **Character Studio** — edit DNA; live renders a turnaround sheet; pick anchor.
4. **Art Director** — compiles panel + DNA + style → SDXL prompt/negative/seed (`engines/artDirector.ts`). Web owns prompt logic; worker stays thin.
5. **Storyboard Studio** — reorder/edit panels, shot, camera, duration.
6. **Comic Publisher/Reader** — page grid + vertical webtoon; balloons are HTML/SVG overlays (never baked into art) so text stays editable and accessible.
7. **Consistency Inspector** — live: OpenCLIP cosine sim panel↔anchor. Demo: palette-distance heuristic, labelled as heuristic.
8. **Voice Studio** — live: Kokoro-82M. Demo: Web Speech API (browser voice, labelled).
9. **Motion Studio** — canvas renderer: per-panel camera move (Ken Burns), balloon timing, audio sequencing. Live export: worker FFmpeg → MP4.
10. **Export Studio** — project JSON, PNG pages, WebM (client MediaRecorder), MP4 (live).
11. **Library & Showcase** — IndexedDB projects; bundled showcase production.
12. **GPU Evidence** — reads worker `GET /v1/evidence` (live) or bundled `public/demo/evidence.json` captured from real runs. Empty state when none.

## Contracts
`shared/fixtures/*.json` are canonical examples. `apps/web/src/lib/contracts.ts` (zod) and `services/gpu/app/schemas.py` (pydantic) must both validate every fixture — enforced by `contracts.test.ts` and `tests/test_contracts.py`. Field names are camelCase on the wire.

## Worker API (v1)
| Method | Path | Purpose |
|---|---|---|
| GET | /health | liveness, no auth |
| GET | /v1/capabilities | loaded providers, GPU name, budget remaining |
| POST | /v1/story/direct | StoryInput → Screenplay |
| POST | /v1/images/render | RenderRequest → AssetRef (SDXL [+IP-Adapter]) |
| POST | /v1/consistency/score | ConsistencyRequest → ConsistencyResult |
| POST | /v1/voice/synthesize | VoiceRequest → AssetRef (wav) |
| POST | /v1/motion/render | MotionRequest → AssetRef (mp4) |
| GET | /v1/evidence | EvidenceEntry[] |
| GET | /assets/{name} | generated files |

## Safety
`safety.ts`/`safety.py`: blocklist for sexual content, minors-in-unsafe-contexts, real-person names list hook, gore; applied to story text and compiled prompts before any generation. Negative prompt always includes NSFW terms.

## GPU Connect (post-showcase, v0.2)
Bring-your-own-compute. Details: `docs/GPU_CONNECT.md`, security: `docs/GPU_CONNECT_SECURITY.md`.
```
 Browser tab (any CineInk origin on the allowlist)
   │  fetch http://127.0.0.1:7865  (Bearer session token, in memory only)
   ▼
 CINEINK Connect  services/connect  (loopback only; Host + Origin checks; pairing; limits; history)
   ├─ managed worker:  python -m uvicorn app.main:app --host 127.0.0.1 --port <rand>  (watchdog: dies with companion)
   ├─ attached worker: 127.0.0.1:<port>
   └─ ssh -F none -N -L 127.0.0.1:<rand>:127.0.0.1:8000 -- <host>   (StrictHostKeyChecking=yes, own known_hosts)
                                                    └─► worker on the user's Vast.ai instance / server
```
- Web: `lib/connect/{client,store,sshParse}.ts`, `lib/providers/connect.ts` (capability-gated routing, uploads references, imports results as data URLs), `components/connect/*`, page `/connect`.
- Worker additions (0.2.0): `GET /v1/system` (nvidia-smi / torch / disk / cached weights), `POST /v1/assets/upload` (Pillow-validated), `app/parentwatch.py`.
- Capability negotiation (`cineink_connect/features.py`): worker providers × CUDA visibility × VRAM (models.json) → ready | mock | not_enabled | no_cuda | insufficient_vram | batch_only.
