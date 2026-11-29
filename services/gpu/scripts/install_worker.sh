#!/usr/bin/env bash
# Install the CINEINK worker on a Vast.ai instance that the supervising adult has
# ALREADY rented and started by hand (docs/GPU_RUNBOOK.md). This script never rents,
# starts, stops or pays for anything, and never touches billing.
#
#   bash scripts/install_worker.sh            # install + offline checks
#   bash scripts/install_worker.sh --remote   # also confirm model files exist on the Hub
#
# Expects: a CUDA PyTorch image (Python 3.10–3.12), this repo checked out, and
# services/gpu/.env filled in from .env.example (never commit .env).
set -euo pipefail

cd "$(dirname "$0")/.."
REMOTE_FLAG=""
USE_IMAGE_TORCH=0
for arg in "$@"; do
  if [[ "$arg" == "--remote" ]]; then REMOTE_FLAG="--remote"; fi
  # Fallback when the host driver is older than the lock's CUDA 13 wheels: keep the image's
  # CUDA torch, install the rest unpinned, then RECORD exactly what was installed.
  if [[ "$arg" == "--use-image-torch" ]]; then USE_IMAGE_TORCH=1; fi
done

echo "== CINEINK worker install ($(date -u +%FT%TZ))"
python3 --version
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader || echo "WARN: nvidia-smi not available"

if [[ ! -f .env ]]; then
  echo "ERROR: services/gpu/.env missing. Copy .env.example and set CINEINK_WORKER_TOKEN (32+ random chars)." >&2
  exit 1
fi
set -a; source .env; set +a
if [[ -z "${CINEINK_WORKER_TOKEN:-}" || ${#CINEINK_WORKER_TOKEN} -lt 32 ]]; then
  echo "ERROR: CINEINK_WORKER_TOKEN must be at least 32 characters." >&2
  exit 1
fi
if [[ "${CINEINK_ALLOW_NO_AUTH:-0}" == "1" ]]; then
  echo "ERROR: CINEINK_ALLOW_NO_AUTH=1 is for local development only. Refusing to install on a public instance." >&2
  exit 1
fi
if [[ "${CINEINK_GPU_HOURLY_USD:-0}" == "0" || "${CINEINK_GPU_HOURLY_USD:-0}" == "0.0" ]]; then
  echo "WARN: CINEINK_GPU_HOURLY_USD is 0 — enter the rented \$/hour from the Vast console so cost estimates are real."
fi

# System packages: ffmpeg (motion) and espeak-ng (Kokoro phonemes).
if command -v apt-get >/dev/null; then
  apt-get update -qq && apt-get install -y -qq ffmpeg espeak-ng >/dev/null
fi

python3 -m venv .venv --system-site-packages   # reuse the image's CUDA torch
.venv/bin/pip install -q --upgrade pip
# Pinned versions (resolved for linux x86_64 / CPython 3.11). Torch from the image is kept
# when it already satisfies the pin; otherwise pip installs the pinned wheel.
if [[ "$USE_IMAGE_TORCH" == "1" ]]; then
  python3 -c "import torch; assert torch.cuda.is_available(); print('image torch', torch.__version__, 'cuda', torch.version.cuda)"
  grep -v -E '^\s*torch' requirements-gpu.txt > /tmp/req-no-torch.txt
  .venv/bin/pip install -q -r /tmp/req-no-torch.txt huggingface_hub
else
  .venv/bin/pip install -q -r requirements-gpu.lock.txt
  .venv/bin/pip install -q huggingface_hub
fi
# Exact versions that will run, kept with the evidence.
.venv/bin/pip freeze > requirements-gpu.session.txt
.venv/bin/python -c "import torch,diffusers,transformers; print('torch',torch.__version__,'cuda',torch.version.cuda,'| diffusers',diffusers.__version__,'| transformers',transformers.__version__)"

echo "== Compatibility check"
.venv/bin/python scripts/check_models.py $REMOTE_FLAG

echo "== Unit tests (mock providers, no GPU time)"
.venv/bin/pip install -q -r requirements-dev.txt
.venv/bin/python -m pytest -q

cat <<'EOF'

Installed. Next (see docs/GPU_RUNBOOK.md):
  1. Start:   .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000   (localhost only; reach it over SSH)
  2. Health:  curl http://localhost:8000/health
  3. Warm-up: curl -X POST -H "Authorization: Bearer $CINEINK_WORKER_TOKEN" -d '{"capability":"image"}' localhost:8000/v1/admin/warmup
              (downloads ~11 GB for SDXL + IP-Adapter on first run; logged as kind=warmup, not inference)
  4. Emergency stop: curl -X POST -H "Authorization: Bearer $CINEINK_WORKER_TOKEN" http://localhost:8000/v1/admin/disable
  5. When finished: STOP/DESTROY the instance in the Vast console (only that stops billing).
EOF
