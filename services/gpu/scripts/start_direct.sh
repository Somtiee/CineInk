#!/usr/bin/env bash
# GPU Connect "Direct HTTPS": run the CINEINK worker on a GPU machine YOU rented and print a Connect link.
#
#   bash scripts/install_worker.sh      # once
#   bash scripts/start_direct.sh        # prints:  https://cineink.vercel.app/connect#worker=...&key=...
#   bash scripts/stop_direct.sh         # stops the worker and the tunnel (does NOT stop the rental)
#
# How it works: the worker listens on 127.0.0.1:8000 only; a Cloudflare quick tunnel (cloudflared, pinned
# release, SHA-256 verified) gives it a random https://*.trycloudflare.com address. The browser calls that
# address directly with the worker key: nothing goes through CineInk's servers.
# The worker answers only requests carrying the key, and its CORS allows only $CINEINK_SITE.
# This script never rents, starts, stops or pays for anything.
set -euo pipefail
cd "$(dirname "$0")/.."

SITE="${CINEINK_SITE:-https://cineink.vercel.app}"
CF_VERSION="2026.11.2"
CF_SHA256="56f13335143ec0e22772963290683a84a04114a35ec64cbc794a4d39ff9bb8cf"   # cloudflared-linux-amd64, from the GitHub release digest
PORT="${CINEINK_PORT:-8000}"
mkdir -p data bin

[[ -x .venv/bin/uvicorn ]] || { echo "ERROR: run 'bash scripts/install_worker.sh' first." >&2; exit 1; }
[[ -f .env ]] || cp .env.example .env
sed -i 's/\r$//' .env                                   # a CRLF .env would corrupt every value
if ! grep -qE '^CINEINK_WORKER_TOKEN=.{32,}$' .env; then
  KEY=$(python3 -c "import secrets;print(secrets.token_urlsafe(32))")
  if grep -q '^CINEINK_WORKER_TOKEN=' .env; then sed -i "s|^CINEINK_WORKER_TOKEN=.*|CINEINK_WORKER_TOKEN=$KEY|" .env; else echo "CINEINK_WORKER_TOKEN=$KEY" >> .env; fi
fi
if grep -q '^CINEINK_CORS_ORIGINS=' .env; then sed -i "s|^CINEINK_CORS_ORIGINS=.*|CINEINK_CORS_ORIGINS=$SITE|" .env; else echo "CINEINK_CORS_ORIGINS=$SITE" >> .env; fi
grep -q '^CINEINK_ALLOW_NO_AUTH=1' .env && { echo "ERROR: CINEINK_ALLOW_NO_AUTH=1 is not allowed on a reachable worker." >&2; exit 1; }
chmod 600 .env
set -a; . ./.env; set +a

# cloudflared: exact release, checksum-verified before it is ever executed.
if [[ ! -x bin/cloudflared ]]; then
  echo "== Downloading cloudflared $CF_VERSION"
  curl -fsSL -o bin/cloudflared.download "https://github.com/cloudflare/cloudflared/releases/download/$CF_VERSION/cloudflared-linux-amd64"
  echo "$CF_SHA256  bin/cloudflared.download" | sha256sum -c - >/dev/null || { echo "ERROR: cloudflared checksum mismatch; not running it." >&2; rm -f bin/cloudflared.download; exit 1; }
  chmod +x bin/cloudflared.download && mv bin/cloudflared.download bin/cloudflared
fi

# Worker (localhost only).
if ! curl -sf "http://127.0.0.1:$PORT/health" >/dev/null; then
  echo "== Starting the worker on 127.0.0.1:$PORT (providers: ${CINEINK_PROVIDERS:-mock})"
  setsid nohup .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port "$PORT" > data/worker.log 2>&1 < /dev/null &
  echo $! > data/worker.pid
  for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:$PORT/health" >/dev/null && break; sleep 1; done
  curl -sf "http://127.0.0.1:$PORT/health" >/dev/null || { echo "ERROR: worker did not start; see data/worker.log" >&2; exit 1; }
fi

# HTTPS tunnel.
[[ -f data/tunnel.pid ]] && kill "$(cat data/tunnel.pid)" 2>/dev/null || true
echo "== Opening the HTTPS tunnel"
: > data/tunnel.log
setsid nohup bin/cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" > data/tunnel.log 2>&1 < /dev/null &
echo $! > data/tunnel.pid
URL=""
for _ in $(seq 1 180); do   # a new quick-tunnel hostname can take 1–3 minutes to start resolving
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' data/tunnel.log | head -1 || true)
  [[ -n "$URL" ]] && curl -sf --max-time 5 "$URL/health" >/dev/null && break
  sleep 1
done
[[ -n "$URL" ]] && curl -sf --max-time 10 "$URL/health" >/dev/null || { echo "ERROR: tunnel did not come up; see data/tunnel.log" >&2; exit 1; }

LINK=$(python3 - "$SITE" "$URL" "$CINEINK_WORKER_TOKEN" <<'PY'
import sys, urllib.parse
site, url, key = sys.argv[1:]
print(f"{site}/connect#" + urllib.parse.urlencode({"worker": url, "key": key}))
PY
)
echo "$LINK" > data/CONNECT_LINK.txt
chmod 600 data/CONNECT_LINK.txt
cat <<EOF

  ============================================================================
  CINEINK GPU Connect is ready. Open this link in your browser:

  $LINK

  Keep it private: anyone with this link can use this GPU while it runs.
  Stop sharing it:  bash scripts/stop_direct.sh   (a new start gives a new address)
  Billing: stopping the worker does NOT stop your rental. Destroy the instance
  in the Vast.ai console when you're done.
  ============================================================================
EOF
