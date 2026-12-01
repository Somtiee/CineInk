#!/usr/bin/env bash
# Vast.ai template "On-start script" for CINEINK GPU Connect (Direct HTTPS).
# Paste this into a Vast template (image: a CUDA/PyTorch Ubuntu image, Python 3.10–3.12, 40 GB disk).
# On first boot it installs the pinned CINEINK worker release and prints a Connect link to the
# instance log and to /root/CINEINK_CONNECT_LINK.txt. It never rents, stops or pays for anything.
set -euo pipefail
TAG="${CINEINK_TAG:-gpu-connect-v0.3.0}"
export CINEINK_SITE="${CINEINK_SITE:-https://cineink.vercel.app}"
cd /root
if [[ ! -d CineInk ]]; then
  git clone -q --branch "$TAG" --depth 1 https://github.com/Somtiee/CineInk.git
fi
cd CineInk/services/gpu
echo "CINEINK release $TAG at $(git -C ../.. log -1 --format=%H)"
if [[ ! -f .env ]]; then
  cp .env.example .env
  sed -i 's/\r$//' .env
  sed -i "s|^CINEINK_PROVIDERS=.*|CINEINK_PROVIDERS=${CINEINK_PROVIDERS:-diffusers,openclip}|" .env
  KEY=$(python3 -c "import secrets;print(secrets.token_urlsafe(32))")
  sed -i "s|^CINEINK_WORKER_TOKEN=.*|CINEINK_WORKER_TOKEN=$KEY|" .env
fi
[[ -x .venv/bin/uvicorn ]] || bash scripts/install_worker.sh
bash scripts/start_direct.sh
cp data/CONNECT_LINK.txt /root/CINEINK_CONNECT_LINK.txt
