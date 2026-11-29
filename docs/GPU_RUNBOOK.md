# GPU deployment runbook (Vast.ai, manual, adult-supervised)

The code never rents, starts, stops, tops up or pays for anything. Every step below that costs money is done **by hand by the supervising adult** in https://cloud.vast.ai/ after they approve it. Budget rules: [GPU_BUDGET.md](GPU_BUDGET.md). Nothing here has run on a GPU yet. It has only been tested against the mock worker (see "Verified so far").

## 0. Before renting (free, do on your own machine)
- `cd services/gpu && .venv/Scripts/python -m pytest` passes. It covers auth, the kill switch, limits, timeouts, the benchmark and the lock file.
- Pick a benchmark config: [`scripts/benchmark.example.json`](../services/gpu/scripts/benchmark.example.json) gives 18 renders plus 1 anchor, about 3 min of GPU time.
- Generate a worker token of 32 or more random characters and an `OPERATOR_KEY` of 16 or more for Vercel. Keep both out of git.

## 1. Choose the instance (adult)
- 1× GPU with **≥ 24 GB VRAM**. All four providers together need about 20 GB (`models.json`). A 16 GB card can run `diffusers` alone.
- Filter **max CUDA ≥ 13.0**. The lock pins `torch==2.15.0` with CUDA 13 wheels, which needs a recent NVIDIA driver. `check_models.py` fails fast if CUDA does not initialise.
- **≥ 60 GB disk.** Weights are about 18 GB, plus the pip cache.
- Template: PyTorch (CUDA), Python 3.11. Expose port 8000. Record the $/h shown and enter it as `CINEINK_GPU_HOURLY_USD`.
- Write down the start time and the approval in the ledger (GPU_BUDGET.md).

## 2. Install (on the instance)
```bash
git clone <your repo> cineink && cd cineink/services/gpu
cp .env.example .env && nano .env      # token, GPU_HOURLY_USD, PROVIDERS=diffusers,openclip,kokoro,llm
bash scripts/install_worker.sh --remote
```
`install_worker.sh` does the following:
- Refuses a short token or `CINEINK_ALLOW_NO_AUTH=1`.
- Installs ffmpeg and espeak-ng.
- Installs **`requirements-gpu.lock.txt`**: exact versions with sha256 hashes, resolved for linux x86_64 / CPython 3.11 by `uv pip compile`.
- Runs `scripts/check_models.py --remote` (Python, package minimums, CUDA, VRAM, disk, every model file present on the Hub).
- Runs the unit tests.

It downloads no weights. The first real request downloads them, and that time is billed.

Regenerate the lock (free, on any machine) after changing `requirements-gpu.txt`:
```bash
uv pip compile requirements-gpu.txt --python-platform x86_64-manylinux_2_28 --python-version 3.11 --generate-hashes --no-header -o requirements-gpu.lock.txt
```
Do **not** use `pip install --dry-run --platform …` for this. It evaluates environment markers for the machine it runs on, so it produced a Windows-flavoured lock with no CUDA wheels.

## 3. Start and smoke-test
```bash
set -a; source .env; set +a
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
curl localhost:8000/health
curl -H "Authorization: Bearer $CINEINK_WORKER_TOKEN" localhost:8000/v1/capabilities   # disabled:false, limits, spent
```
On Vercel, set `GPU_WORKER_URL`, `GPU_WORKER_TOKEN` and `OPERATOR_KEY`. Optionally set `CINEINK_LIVE_MAX_PER_MIN` (default 20). Sign in on `/settings` as operator.

## 4. Server-side controls (always on)
| Control | Worker env (default) | Response |
|---|---|---|
| Bearer token on every `/v1` + `/assets` route | `CINEINK_WORKER_TOKEN` (required) | 401 |
| Emergency stop | `CINEINK_DISABLED=1` (sticky) or `POST /v1/admin/disable` (writes `data/DISABLED`) | 503 |
| Jobs per hour (sliding window) | `CINEINK_MAX_JOBS_PER_HOUR` (120) | 429 |
| Concurrency, bounded queue wait | `CINEINK_MAX_CONCURRENT` (1), `CINEINK_MAX_QUEUE_WAIT_S` (2) | 429 |
| Per-job timeout (SDXL aborts at the step callback; others are answered at the deadline) | `CINEINK_JOB_TIMEOUT_S` (180) | 504 |
| Budget | `CINEINK_BUDGET_USD` (5), `CINEINK_GPU_HOURLY_USD` | 402 |
| Proxy kill switch / rate limit | Vercel `CINEINK_LIVE_DISABLED=1`, `CINEINK_LIVE_MAX_PER_MIN` | 503 / 429 |

**Emergency stop:** the operator panel's "Emergency stop" button, or
`curl -X POST -H "Authorization: Bearer $CINEINK_WORKER_TOKEN" http://<host>:8000/v1/admin/disable`.
This refuses new jobs. **It does not stop billing.** Only stopping or destroying the instance in the Vast console does that.

## 5. Benchmark (baseline vs reference-conditioned)
```bash
.venv/bin/python scripts/benchmark_consistency.py --url http://localhost:8000 --token "$CINEINK_WORKER_TOKEN" --out bench-live
# fill in bench-live/review.csv: decision = accepted | rejected, notes
.venv/bin/python scripts/contact_sheet.py bench-live
```
For every prompt and seed, both conditions share the prompt, negative, seed, size, steps, guidance and sampler. Only the IP-Adapter reference differs: scale 0 with no image versus the anchor at `ipAdapterScale`. The run records the following per image, plus failed outputs:
- latency
- worker seconds
- est. cost
- seed and dimensions
- OpenCLIP similarity of the region

Scores are a **proxy**. They do not prove identity, and the human `review.csv` decides. Copy `bench-live/` into `services/gpu/benchmarks/` and quote only those numbers.

## 6. Production renders, then shut down
1. Use Art Director → "Export render plan", then run `scripts/render_plan.py --plan … --out render-out`. Outputs are relabelled `gpu-cached`.
2. Export the review log from Art Director ("Export review log", CSV).
3. Download `data/evidence.jsonl`, `render-out/` and `bench-live/`. Screenshot the Vast billing page.
4. **Destroy the instance** in the Vast console. Record the end time and actual spend in the ledger.

## Verified so far (no GPU, 2026-11-28)
- `pytest`: 50 passed, 1 skipped. Covers the guards, the lock contents, `check_models` pass/fail cases, and the benchmark with failures and contact sheet.
- Over real HTTP against a local **mock** worker:
  - The benchmark completed 18/18 renders and wrote `services/gpu/benchmarks/mock-2026-11-28/`, labelled MOCK.
  - Baseline and reference scores are identical because the mock image provider ignores the reference. This proves the plumbing only.
  - Kill-switch drill: disable → render 503 → enable.
- `check_models.py` on the dev laptop correctly **fails** (no CUDA, no transformers).
- All model files in `models.json` were confirmed to exist on the Hugging Face Hub (HTTP 302 to CDN).
