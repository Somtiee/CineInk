# THE LAST LIGHTHOUSE: GPU production session (one RTX 3090, adult-supervised)

**Status (2026-11-28): READY, NOT RUN.** No GPU has been rented and no money spent. Everything below has only been rehearsed against the local mock worker. All renting, funding, stopping and destroying is done **by hand by the supervising adult** in the Vast console. The code cannot do any of it.

General install and controls are in [GPU_RUNBOOK.md](GPU_RUNBOOK.md); money rules are in [GPU_BUDGET.md](GPU_BUDGET.md).

---

## 0. Go / no-go (decide before renting)

| Check | Status |
|---|---|
| Entrant eligibility | **Open.** The rules require entrants to be 18+, one person and one Vast account per entry. The Vast account used, and the entry, must belong to an eligible adult, or confirm with Vast first. |
| Deadline | Entries and the public post close **Sun Nov 29 2026, 11:59 PM PT**. Entries are judged as they exist at Nov 30, 00:00 PT. |
| GPU-usage rule | "At least one GPU-hour in total on your Vast account between Nov 4 and Nov 29". **Idle rental time does not count.** Verified from Vast account records, for finalists. |
| Funding | $5 target, **actual spend target < $4**. Do not save a card for autobilling. Vast's billing page describes "Autobilling (credit card only)"; leave it off. |
| Worker readiness | Done. Worker tests: 61 passed, 1 skipped; plus a full mock dress rehearsal (see BUILD_STATE). |

Do not rent if the eligibility row is unresolved or there is not enough time left to finish (allow at least 3 hours before the deadline).

## 1. Choose the instance (adult, in cloud.vast.ai → Search)

- **GPU:** 1× RTX 3090 24 GB. Equivalents: RTX 4090, A5000, or A6000/L40 if cheaper.
- **Rental type:** on-demand, not interruptible. An interruption mid-stage wastes paid time.
- **Hosts:** verified only, reliability ≥ 98%.
- **Disk:** 80 GB. Weights are about 18 GB plus the pip cache and outputs.
- **CUDA:** filter **max CUDA ≥ 13.0** so the hashed lock (torch 2.15, CUDA 13 wheels) installs as-is. If no affordable host qualifies, accept CUDA ≥ 12.4 and install with `--use-image-torch` (step 3).
- **Bandwidth:** check the host's **download $/TB** before renting. It is set per host and charged on every byte; first-run downloads are about 20 GB. Prefer hosts at or below $5/TB.
- **Template:** a PyTorch (CUDA) image with SSH. No HTTP ports need opening: the worker binds to `127.0.0.1` and is reached over SSH. This is the "no unrestricted public GPU" rule.
- **Before clicking Rent:** write the shown $/hr, storage $/GB/month and bandwidth $/TB into the ledger in GPU_BUDGET.md.

CLI equivalent (adult's API key, read-only search):
```
vastai search offers 'gpu_name=RTX_3090 num_gpus=1 rentable=true verified=true reliability>0.98 cuda_vers>=13.0 disk_space>=80 inet_down>=300' -o dph_total
```

## 2. Estimated time and cost (estimates, not measurements)

| Phase | GPU work | Est. wall time |
|---|---|---|
| Install, lock, `check_models` | none | 10–15 min |
| Weight downloads (~18 GB) + first loads | none (logged as `warmup`) | 5–15 min, host-dependent |
| Stage A: 6 anchor candidates + 4 sheets | 10 images | ~3 min |
| Stage B: 14 expression/pose refs (anchor-conditioned) | 14 | ~4 min |
| Stage C: 10 environment plates | 10 | ~3 min |
| Stage D: 4 cover takes | 4 | ~1 min |
| Stage E: 15 panels × 2 takes | 30 | ~8 min |
| Benchmark: 2 prompts × 3 seeds × 2 conditions | 12 | ~3 min |
| Selective regenerations (~10) + OpenCLIP scoring | ~10 | ~4 min |
| Stage W: 15 webtoon panels (optional) | 15 | ~4 min |
| Stage H: 5 style examples (optional) | 5 | ~1.5 min |
| Human review pauses (A→anchor, E→regen) | none | 20–40 min |

The ~15 s per image figure is an **estimate** for SDXL at about 1 MP, 28 steps, fp16 on a 3090. The first stage-A timings replace it.
- **Active inference:** about 30–40 min for the full plan.
- **Instance runtime:** about 1.5–2 h.

**GPU-hour rule:**
- Productive inference alone may fall short of 60 minutes.
- Setup, downloads and review pauses are project work, but the rules exclude "idle rental time", and how Vast counts it is not documented.
- Do **not** pad. If more genuine work is wanted, raise `PANEL_TAKES=3` (more choice per panel) and run stages W and H.
- State the measured numbers truthfully in the post.

**Money, at an assumed $0.15–0.40/hr (check the live price):**

| Item | Estimate |
|---|---|
| GPU, 2 h | $0.30–0.80 |
| Storage, 80 GB for ~2 h | < $0.05 |
| Bandwidth, ~20 GB down | ≤ $0.10 at ≤ $5/TB |
| **Total** | **≈ $0.50–1.00**, well under the $4 target |

`--stop-at-usd 3.50` makes `produce.py` refuse new renders once the worker's logged estimate reaches $3.50. That estimate is **not** a provider cap: the Vast billing page is the truth. Check it after each stage.

## 3. Deploy (laptop → instance)

On the laptop, in PowerShell from `D:\CINEINK`:
```powershell
tar.exe -czf cineink-worker.tgz --exclude=services/gpu/.venv --exclude=services/gpu/data --exclude=services/gpu/production/run --exclude=services/gpu/benchmarks --exclude=__pycache__ --exclude=.pytest_cache --exclude=services/gpu/.env services/gpu shared
```
```powershell
scp -P <SSH_PORT> cineink-worker.tgz root@<HOST>:/workspace/
```
On the instance (`ssh -p <SSH_PORT> root@<HOST> -L 8000:localhost:8000`):
```bash
cd /workspace && tar -xzf cineink-worker.tgz && cd services/gpu
cp .env.example .env && nano .env
#   CINEINK_WORKER_TOKEN=<32+ random chars>   CINEINK_ALLOW_NO_AUTH=0
#   CINEINK_PROVIDERS=diffusers,openclip      (add kokoro,llm only if narration/LLM are run)
#   CINEINK_GPU_HOURLY_USD=<the $/hr you rented at>   CINEINK_BUDGET_USD=4.0
#   CINEINK_MODEL_LOADING=lazy   CINEINK_MAX_JOBS_PER_HOUR=240   CINEINK_JOB_TIMEOUT_S=180
bash scripts/install_worker.sh --remote            # or: --remote --use-image-torch  (CUDA < 13 host)
nvidia-smi | tee production-nvidia-smi.txt
tmux new -s worker '.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 2>&1 | tee worker.log'
```
Smoke test and drills, in a second tmux window:
```bash
set -a; source .env; set +a; export CINEINK_URL=http://127.0.0.1:8000
A="Authorization: Bearer $CINEINK_WORKER_TOKEN"
curl -s -X POST -H "$A" -d '{"capability":"image"}' $CINEINK_URL/v1/admin/warmup      # load SDXL + IP-Adapter (logged as warmup)
curl -s -X POST -H "$A" -H 'content-type: application/json' -d @../../shared/fixtures/render-request.json $CINEINK_URL/v1/images/render
curl -s -X POST -H "$A" $CINEINK_URL/v1/admin/disable && curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "$A" -H 'content-type: application/json' -d @../../shared/fixtures/render-request.json $CINEINK_URL/v1/images/render   # expect 503
curl -s -X POST -H "$A" $CINEINK_URL/v1/admin/enable
curl -s -H "$A" $CINEINK_URL/v1/capabilities | python3 -m json.tool                    # gpu, limits, models, spent
```
**Stop and investigate if** the smoke render fails, or if peak VRAM (`/v1/evidence`, `vramPeakMb`) for a 1024² render is above about 16 GB. That would mean fp16 didn't take.

## 4. Produce (on the instance; every command is resumable)
```bash
P=".venv/bin/python scripts/produce.py --stop-at-usd 3.50"
$P render --stage A && $P sheet --stage A          # 10 images
```
Download `production/run/sheet_A.png` (`scp -P <port> root@<host>:/workspace/services/gpu/production/run/sheet_A.png .`) and review it with the art director.
- Pick **one** anchor per character: single figure, full body, on-model, no text, clean hands.
- Fill in `production/run/review.csv` (`decision` = accepted/rejected, plus notes), then:
```bash
$P anchor --reviewer "<name>" char-nell=anchor-char-nell-t<N> char-perch=anchor-char-perch-t<N>
$P render --stage B && $P render --stage C && $P render --stage D && $P render --stage E
$P score && $P sheet --stage B && $P sheet --stage C && $P sheet --stage D && $P sheet --stage E
```
Review B–E.
- Reject unwanted text or lettering, warped anatomy, extra figures, off-model hair/coat/palette, and broken architecture.
- Accept at most one take per panel.
- Regenerate only what failed, then check spend:
```bash
$P regen --note "coat colour drift" <item-id> [<item-id> …] && $P score && $P sheet --stage E
$P benchmark                                         # baseline vs anchor-conditioned, identical settings
$P status && $P evidence                             # check spend vs the Vast billing page now
# optional if time/budget allow: $P render --stage W ; $P render --stage H
```
**Capture evidence while it runs** (unedited):
- A screen recording of the SSH terminal during a stage, with `watch -n1 nvidia-smi` beside it.
- The anchor approval command.
- One `regen`.
- The Vast instance page showing the GPU and runtime.

## 5. Export, verify, ingest (before destroying anything)
```bash
$P evidence && cp production-nvidia-smi.txt requirements-gpu.session.txt worker.log production/run/
tar -czf run.tgz production/run && sha256sum run.tgz | tee run.tgz.sha256
```
On the laptop:
```powershell
scp -P <SSH_PORT> root@<HOST>:/workspace/services/gpu/run.tgz* .
```
Check the hash matches, then extract into `services/gpu/production/`:
```powershell
cd D:\CINEINK\services\gpu
.venv\Scripts\python scripts\ingest.py --reviewer "<name>" --slot hero=<accepted env id> --slot cover=<accepted cover id>
.venv\Scripts\python scripts\ingest.py --reviewer "<name>" --verify
.venv\Scripts\python scripts\contact_sheet.py production\run\benchmark
```
Then, in `apps/web`: `npm run build`, `npm test`, and `npm run screens`, and look at the landing, reader and publisher pages with the real art. Every ingested image is labelled **"Pre-rendered on Vast.ai — cached"**.

## 6. Clean-up (operator approval required)
1. Confirm the archive is on the laptop and **`ingest.py --verify` prints `verified`**.
2. The operator approves destruction in writing in the ledger.
3. In the Vast console, **Destroy** the instance. Stopping is not enough: stopped instances still bill storage.
4. Check the Instances page shows none and no volumes remain.
5. Screenshot the billing page, and record the final spend and remaining balance in GPU_BUDGET.md and BUILD_STATE.md.

## 7. Verified references (2026-11-28)

| Model | License | Revision (Hub sha) |
|---|---|---|
| stabilityai/stable-diffusion-xl-base-1.0 | CreativeML Open RAIL++-M. The use restrictions in Attachment A must be passed on. The card also says the model is "intended for research purposes only" and "cannot render legible text"; CINEINK sets all lettering itself. | `462165984030d82259a11f4367a4eed129e94a7b` |
| h94/IP-Adapter (`ip-adapter-plus_sdxl_vit-h`, ViT-H encoder in `models/image_encoder`) | Apache-2.0 | `018e402774aeeddd60609b4ecdb7e298259dc729` |
| laion/CLIP-ViT-H-14-laion2B-s32B-b79K (OpenCLIP) | MIT | `1c2b8495b28150b8a4922ee1c8edee224c284c0c` |
| hexgrad/Kokoro-82M | Apache-2.0 | `f3ff3571791e39611d31c381e3a41a3af07b4987` |
| Qwen/Qwen2.5-1.5B-Instruct | Apache-2.0 | `989aa7980e4cf806f80c7fef2b1adb7bc71aa306` |

**Diffusers API.** The current IP-Adapter guide loads `CLIPVisionModelWithProjection.from_pretrained("h94/IP-Adapter", subfolder="models/image_encoder")` and then `load_ip_adapter("h94/IP-Adapter", subfolder="sdxl_models", weight_name="ip-adapter-plus_sdxl_vit-h.safetensors")`. This matches `SDXLImage`. The guide now writes `dtype=` where older code used `torch_dtype=`, so the worker passes `torch_dtype` and then forces fp16 with an assert.

**Anchor choice.** IP-Adapter Plus is conditioned on image patch embeddings. A 3-view model sheet as the anchor tends to produce extra figures. The plan therefore uses a **single full-body front view** as the anchor, and the turnaround sheets are separate deliverables.
