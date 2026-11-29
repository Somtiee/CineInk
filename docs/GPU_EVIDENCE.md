# GPU evidence (Vast.ai)

Every figure below is read from logged files in this repository. The machine-readable log the website shows is `apps/web/public/demo/evidence.json` (233 entries: 228 GPU jobs + 5 warm-ups).

## Qualifying usage
Contest rule: at least 1 GPU-hour on the entrant's Vast account between Nov 4 and Nov 29, 2026; idle time doesn't count.

| Session (2026-11-29) | Instance | Jobs | Active GPU time | Source |
|---|---|---|---|---|
| Illustration (Prompt 7) | 1× RTX 3090 24 GB, $0.239/h | 210 log entries, 209 jobs + 1 warm-up (SDXL + IP-Adapter renders, OpenCLIP scoring, benchmark, stop/cancel drills) | **2,040 s = 34.0 min** | `services/gpu/production/session/`, `SESSION_REPORT.md` |
| Living panels (Prompt 9c) | 1× RTX 3090 24 GB, $0.438/h | 19 jobs + 4 warm-ups (9 Wan2.2 image-to-video clips, 10 depth maps) | **5,036 s = 83.9 min** | `services/gpu/production/video-run/evidence.jsonl` |
| Failed host (Prompt 9c) | 1× RTX 3090, $0.218/h | 0 (network ~0.2 MB/s; destroyed) | 0 | `docs/GPU_BUDGET.md` |
| **Total** | | **228 GPU jobs** + 5 warm-up entries (233 log entries) | **117.9 min active** | |

Model loading/downloads are logged separately as `warmup` and are **not** counted as active time.

## Spend
- Worker estimates (active seconds × hourly price): $0.14 (illustration) + $0.62 (video) = **$0.76**.
- Vast billing is the source of truth: Prompt 7 session cost **$0.53** (credit $5.00 → $4.47). Prompt 9c actual spend: see `docs/GPU_BUDGET.md` (recorded from the account balance).

## Measured performance
| Workload | GPU | Latency | Peak VRAM |
|---|---|---|---|
| SDXL + IP-Adapter, 1024×640, 28 steps | RTX 3090 | 6.4 s | — |
| SDXL + IP-Adapter, ~1 MP, 28 steps | RTX 3090 | 9.5–10.2 s | 14.7 GB |
| Wan2.2-TI2V-5B, 97 frames 1280×704, 40 steps (CPU offload, tiled VAE) | RTX 3090 | ~622 s per clip | 16.6 GB |
| Depth Anything V2 Small, per image | RTX 3090 | ~0.1 s | — |

## Benchmark: does reference conditioning keep characters consistent?
2 flagship panels × 3 seeds × 2 conditions. Prompt, negative, seed, resolution, steps, CFG and sampler identical; only the IP-Adapter reference differs.

| Condition | OpenCLIP similarity to anchor | Latency |
|---|---|---|
| Text only | mean 0.496 (0.396–0.598) | 10.02 s |
| IP-Adapter 0.45 + approved anchor | mean 0.696 (0.617–0.764) | 10.18 s |

Limitation: OpenCLIP similarity is a proxy; all shipped images also passed human review against the ten gates in `docs/QUALITY_GATES.md`.

## Review outcomes
- Illustration: 56 accepted, 53 rejected (reasons in the session review files).
- Living panels: 7 accepted, 1 rejected (foam appearing in an interior), plus the smoke clip (test only). Decisions: `services/gpu/production/video-run/review.json`.

## Safety drills on the live GPU
- Emergency stop: `POST /v1/admin/disable` → renders return 503 → `/enable` restores.
- Cancel mid-render: 409 after 3.1 s, logged.
