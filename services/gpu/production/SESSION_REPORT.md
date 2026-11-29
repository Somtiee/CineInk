# THE LAST LIGHTHOUSE: live GPU session report (2026-11-29)

Genuine inference on a rented Vast.ai instance. Every number here comes from the worker's evidence log (`session/evidence.jsonl`, `run/evidence_summary.json`) or the run files; nothing is estimated unless marked.

## Instance
- **Hardware:** 1× NVIDIA GeForce RTX 3090, 24 GB, driver 610.57.04, max CUDA 13.3; 80 GB disk.
- **Offer:** verified host, reliability 99.42%, on-demand, **$0.239/hr** shown by Vast (GPU + storage; bandwidth is extra, per host).
- **Image:** `vastai/pytorch` with Python 3.12.16, torch 2.14.1+cu132 (CUDA 13.2).
- **Libraries installed against it:** diffusers 0.43.0, transformers 5.24.1, open_clip 4.2.2. The exact list is in `session/requirements-gpu.session.txt`.
- **Pinned models:**

  | Model | Revision |
  |---|---|
  | SDXL base | `462165984030` |
  | IP-Adapter Plus ViT-H | `018e40277…` |
  | OpenCLIP ViT-H-14 | `1c2b8495…` |

- **Access:** worker bound to 127.0.0.1, reached over SSH only, bearer token generated on the instance (never transmitted).
- **Approval:** session approved by the project owner and Vast account holder (adult) in chat. The owner rented, funded ($5, no autobilling) and destroyed the instance by hand.

## Evidence (worker log)

| Measure | Value |
|---|---|
| GPU jobs | 210 (1 failed: the deliberate cancel drill) |
| Active inference | **2,040.2 s (34.0 min)** |
| Model warm-up (logged separately) | 121.5 s (download of ~11 GB + load) |
| First → last GPU job | 2026-11-29 03:55:50Z → 05:03:34Z |
| Peak VRAM | 14,688 MB |
| Typical latency | 6.4 s at 1024×640, ~9.5–10.2 s at ~1 MP, 28 steps, DPM++ 2M Karras |
| Worker cost estimate | $0.14: inference seconds × $0.239/h only, excluding idle/setup time. **The Vast billing page is the source of truth.** |

**Drills on the live GPU:**
- Emergency stop: `POST /v1/admin/disable` → render returned **503** → `/enable`.
- Cancel mid-render: **409** after 3.1 s, logged with its VRAM.

## Benchmark: text-only vs reference-conditioned (`run/benchmark/`)
2 flagship panels × 3 seeds × 2 conditions. Prompt, negative, seed, 1024², 28 steps, CFG 6.5 and sampler are identical; only the IP-Adapter reference (scale 0.45, the approved Nell anchor) differs.

| Condition | OpenCLIP similarity to anchor (proxy) | Latency |
|---|---|---|
| Baseline (text only) | mean 0.496, range 0.396–0.598 | 10.02 s |
| Reference-conditioned | mean 0.696, range 0.617–0.764 | 10.18 s |

**Results:**
- Reference won on all 6 seeds; it costs about +0.16 s per image.
- **Human review:** all 6 baselines rejected (off-model outfits, or figures too small to identify); all 6 references on-model.
- **Trade-off:** conditioned backgrounds are flatter.
- Similarity is a proxy; it does not prove identity.

## Production outcome (`run/review.csv`, 109 reviewed)
**56 accepted, 53 rejected.** Every row has a reason.

| Group | Accepted |
|---|---|
| Anchors | Nell t3, Perch t2 (approved by the owner) |
| Expression / pose references | 13 |
| Environment plates (Production Bible) | 12 |
| Cover | 1 (cover2-t3, text-conditioned) |
| Story panels | one per panel, 15 (s5-p3 from a selective regeneration) |
| Vertical webtoon panels | 12 |

## What went wrong, and what changed (rejected sets kept with REVIEW.md)
1. **`attempt1-rejected`:** Nell rendered as a man and everything came out monochrome. Fixes: added `CharacterDNA.presentation`, asked for full colour and excluded monochrome.
2. **`attempt2-rejected`:** identity ignored. The compiler sent the character only to SDXL's smaller text encoder; shot, subject and setting are now mirrored into `prompt_2` (bigG, pooled).
3. **`attempt3/4-perch-rejected`:** Perch rendered with light skin. Skin and outfit now follow the descriptor, and "deep umber" (not understood by CLIP) became "Black man, dark brown skin".
4. **`attempt5-allblocks-rejected`:** IP-Adapter Plus copied the anchor's pose and grey backdrop into every panel and cover.
   - Tested on fixed seeds: scale caps 0.30/0.45, a face crop, and up-blocks-only (InstantStyle per-block scale).
   - **Up-blocks only, full anchor, cap 0.5** won and was used for all final passes (`CINEINK_IP_TARGET=up`).
5. **Environment plates from scene summaries** drew modern rooms and no lighthouse. They were rebuilt from the Production Bible entries (C2).

## Known limitations (not fixed)
- "Kneeling" and "back view" pose prompts never worked.
- The five non-house style presets produced near-photographic grey scenes; they are **unvalidated**.
- Perch's anchor wears a jacket, not the DNA's patched fisherman jumper.
- Two takes drew a modern city skyline (rejected).
- s2-p2 is accepted but weak (thin setting).

## Billing (Vast console, read by the owner)
- Credit went from $5.00 to **$4.47**: actual spend **$0.53** for about 2h 8m of rental, including storage and bandwidth.
- Instance destroyed on 2026-11-29; the Instances page shows 0.

## Backup
- `production-backup/run.tgz` (212 MB), SHA-256 `1a7eefcbfe6c569b57c9de1362e258d9d1b535381793b71ab0209a798e9532bd`, verified after download.
- All 209 PNGs open cleanly.
- `ingest.py --verify`: accepted files copied into the web app byte-identical, SHA-256 verified (`run/SHA256SUMS`, signed manifest `run/asset-manifest.json`).
