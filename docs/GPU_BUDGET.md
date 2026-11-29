# GPU budget — $5 additional funding

**Rules:** no automated provisioning, top-ups or purchases in code. A supervising adult (the Vast account holder) rents, starts and **destroys** the instance by hand in https://cloud.vast.ai/ and approves each paid session. Stopped instances can still bill storage — destroy when done.

## Requirement to satisfy
Contest needs **≥ 1 active GPU-hour** between Nov 4–29 2026 (idle doesn't count). Plan ≈ 1.5 h active to be safe.

## Plan (prices are estimates — check the live marketplace before renting)
| Item | Assumption | Est. |
|---|---|---|
| GPU | 1× RTX 3090/4090/A5000, 24 GB VRAM, on-demand, reliable host | ~$0.20–0.50/h (verify) |
| Disk | 60 GB (SDXL ~7 GB, IP-Adapter ~2 GB, LLM ~3 GB, Kokoro <1 GB) | small, per-hour |
| Session 1 | setup + model download + smoke test | ~0.5 h |
| Session 2 | render showcase production: ~6 char sheets, ~20 panels × 2–3 takes, CLIP scoring, Kokoro lines, FFmpeg | ~1.0–1.5 h |
| Buffer | retries | ~0.5 h |
| **Total** | ~2.5 h × ≤$0.50 | **≤ ~$1.25–2.50**, well under $5 |

## Guards in code
- Worker env `CINEINK_BUDGET_USD` (default 5.0) and `CINEINK_GPU_HOURLY_USD` (operator enters the rented price). Every job adds `seconds × hourly/3600` to the evidence log; jobs are refused once the estimate reaches the budget.
- Server-side controls (GPU_RUNBOOK §4): token, emergency stop, jobs/hour, concurrency 1, per-job timeout. Max one job at a time; per-request step/size caps (SDXL ≤ 30 steps, ≤ 1024²).
- `/api/live/*` requires the operator key; no public GPU access.

## Operator runbook
1. Adult approves session + cost in writing (chat/note), records start time.
2. Rent PyTorch CUDA template instance; open port 8000. Set env: `CINEINK_WORKER_TOKEN`, `CINEINK_GPU_HOURLY_USD`, `CINEINK_PROVIDERS=diffusers,openclip,kokoro,llm,ffmpeg`.
3. Install and start per [GPU_RUNBOOK.md](GPU_RUNBOOK.md) (`scripts/install_worker.sh` with the hashed lock, `check_models.py`, then uvicorn).
4. Run `scripts/render_showcase.py` (Prompt 2) — writes assets + `evidence.jsonl`.
5. Download assets/evidence → `apps/web/public/demo/`. Screenshot Vast billing page.
6. **Destroy instance.** Record end time + actual spend in the ledger below.

## Prompt 7 targets
- Fund **$5** at most, with **no saved card / autobilling**. **Actual spend target: under $4**, including GPU, storage and bandwidth.
- `produce.py --stop-at-usd 3.50` and the worker's `CINEINK_BUDGET_USD` are application-side estimates (seconds × the $/h you entered). They are **not** provider spending caps. The Vast billing page is the truth; check it after every stage.
- Storage bills until the instance is **destroyed**; bandwidth is per host ($/TB). See GPU_SESSION_FLAGSHIP.md §1–§2. The estimate is about $0.50–1.00 for a ~2 h session.

## Ledger (actual, fill in by hand)
| Date | Instance/GPU | $/h | Storage $/GB/mo | Bandwidth $/TB | Runtime h | Active inference min | Spend (Vast billing) | Balance after | Approved by | Destroyed (time) |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-29 | Vast instance 63116044, 1× RTX 3090 24 GB (verified, 99.42%) | 0.239 (GPU + 80 GB disk) | per host (see offer) | per host | ~2.15 (2h 8m shown before destroy) | 34.0 (2,040 s logged) | **$0.53** (credit $5.00 → $4.47) | **$4.47** | Project owner (adult account holder) | 2026-11-29, destroyed by owner; Instances (0) confirmed |
| 2026-11-29 | Vast instance 63186529 (host 467312), 1× RTX 3090 24 GB | 0.218 | per host | per host | ~1.0 | **0** (no inference: host download speed ~0.2 MB/s, model download stalled at 5.3/34 GB) | pending (included in balance below) | see next row | Project owner | 2026-11-29, destroyed by owner |
| 2026-11-29 | Vast machine 26840 (Czechia, datacenter), 1× RTX 3090 24 GB, 799 Mbps down | 0.438 + bandwidth | per host | per host | ~2 | **83.9** (5,036 s logged: 9 Wan2.2 clips + 10 depth maps; warmup 33 s excluded) | pending: read the Vast balance | pending | Project owner | 2026-11-29, destroyed by owner after the results archive was verified (SHA-256) |
