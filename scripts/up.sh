#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d --build
for _ in $(seq 1 60); do
  if curl -sf http://localhost:3000/health >/dev/null; then
    echo "Catraca disponível em http://localhost:3000"
    exit 0
  fi
  sleep 1
done
echo "A Catraca não respondeu em /health" >&2
docker compose logs
exit 1
