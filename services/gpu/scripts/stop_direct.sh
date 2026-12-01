#!/usr/bin/env bash
# Stop the GPU Connect worker and its HTTPS tunnel. Does NOT stop or destroy your rented instance.
set -uo pipefail
cd "$(dirname "$0")/.."
for f in data/tunnel.pid data/worker.pid; do
  [[ -f "$f" ]] && kill "$(cat "$f")" 2>/dev/null && echo "stopped $(basename "$f" .pid)"
  rm -f "$f"
done
rm -f data/CONNECT_LINK.txt
echo "The Connect link no longer works. Destroy the instance in the Vast.ai console to stop billing."
