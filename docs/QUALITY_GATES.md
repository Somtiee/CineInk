# Quality gates

A change ships only when every applicable gate passes.

## Code
- [ ] `npm run lint` clean, `npm test` green, `npm run build` succeeds (apps/web)
- [ ] `pytest` green (services/gpu)
- [ ] Contract fixtures validate in both zod and pydantic
- [ ] No secrets committed; `.env*` except `.env.example` ignored

## Honesty
- [ ] Every generated asset shows a provenance badge (procedural / browser / cached GPU / live GPU)
- [ ] Evidence dashboard shows only logged entries; empty state otherwise
- [ ] No disabled feature without a visible reason; no button without a handler

## UX
- [ ] 375 / 768 / 1280 px layouts usable (Playwright viewport tests)
- [ ] Keyboard navigable, visible focus, alt text for panels, `prefers-reduced-motion` honoured
- [ ] LCP-friendly landing (no blocking GPU calls)

## Safety
- [ ] Story text and prompts pass `safety` check before generation; blocked input shows a clear message
- [ ] Original characters only; real-person/celebrity names refused in live mode

## Publishing (Prompt 6 — Comic Publisher + Reader)
- [ ] Preflight shows **0 errors** for the flagship in every format (print-comic, web-page, webtoon); text never overflows a balloon or caption (`fitText` → error issue otherwise)
- [ ] Lettering is rendered by the publisher (SVG/canvas), never baked into art; SVG, PNG and PDF come from the same display list
- [ ] Print PDF: trim 168.3×260.4 mm + 3.2 mm bleed at 300 dpi; page count multiple of 4 or a visible note
- [ ] Balloons stay inside their panel frame; reading-order badges and handles never cover lettering in the editor
- [ ] Reader: keyboard (←/→/Home/End/+/-/0/F), swipe/tap, pinch/ctrl-wheel zoom, full screen, vertical (webtoon) mode on phones; `prefers-reduced-motion` disables page-turn animation
- [ ] Screenshots of the publisher, reader (pages + vertical) and storyboard inspected at 375 and 1280 before release

## Consistency Inspector (Prompt 6)
- [ ] Scores are labelled a **similarity proxy**; UI states embeddings neither prove identity nor guarantee continuity
- [ ] Demo/mock histogram scores are never banded "strong"; procedural draft frames are flagged as meaningless to score
- [ ] Each tile shows the approved reference, the compared region (editable), score + method, findings and a human verdict; the human verdict wins
- [ ] "Regenerate flagged" only queues panels a reviewer flagged or that scored weak on OpenCLIP

## GPU readiness (before any paid session — GPU_RUNBOOK.md)
- [ ] Worker refuses to boot without a token; every `/v1` route needs it (401)
- [ ] Emergency stop works: `POST /v1/admin/disable` → jobs 503 → `/enable`; `CINEINK_DISABLED=1` cannot be lifted over the API
- [ ] Hourly job limit (429), concurrency + bounded queue wait (429), per-job timeout (504; SDXL aborts at the step callback), budget (402) — all covered by `tests/test_guards.py`
- [ ] Proxy: operator cookie, `CINEINK_LIVE_DISABLED`, per-minute rate limit, admin paths POST-only
- [ ] `requirements-gpu.lock.txt` (hashed, linux/3.11) contains every requirement and CUDA wheels; `check_models.py` passes on the instance before weights download
- [ ] Benchmark: baseline vs reference with matched settings; latency, seeds, sizes, scores, failures and `review.csv` decisions recorded; MOCK runs labelled MOCK and never quoted as results

## Production (the showcase, 4–6 scenes)
- [ ] Characters recognisable across all panels (CLIP ≥ threshold or manual review noted)
- [ ] Readable lettering, balloons never cover faces where avoidable
- [ ] Narrated motion comic plays end-to-end with audio, 60–120 s
- [ ] Evidence log covers ≥ 1 active GPU-hour before Nov 29 11:59 PM PT
