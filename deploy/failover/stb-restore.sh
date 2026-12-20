#!/usr/bin/env bash
set -euo pipefail

SRC_FILE="${1:?Usage: stb-restore.sh <db-or-gz-path> [stb-proj]}"
STB_PROJ="${2:-/root/berangkatpas}"
RAW_DB="/tmp/bp-restore-raw.db"

cleanup() {
  rm -f "$RAW_DB" "$SRC_FILE" 2>/dev/null || true
}
trap cleanup EXIT

if [[ "$SRC_FILE" == *.gz ]]; then
  gzip -dc "$SRC_FILE" > "$RAW_DB"
else
  cp -f "$SRC_FILE" "$RAW_DB"
fi

if [[ ! -s "$RAW_DB" ]]; then
  echo "Restored DB file is empty" >&2
  exit 1
fi

cd "$STB_PROJ"

ensure_core_up() {
  docker compose up -d --no-deps core >/dev/null 2>&1 || true
}
trap 'ensure_core_up; cleanup' EXIT

docker compose stop -t 5 core >/dev/null
docker compose cp "$RAW_DB" core:/data/incoming.db >/dev/null
docker compose run --rm --no-deps -u root --entrypoint sh core -c \
  'mv -f /data/incoming.db /data/berangkatpas.db && rm -f /data/berangkatpas.db-wal /data/berangkatpas.db-shm && chown node:node /data/berangkatpas.db' >/dev/null
docker compose up -d --no-deps core >/dev/null
trap cleanup EXIT

docker compose up -d --no-deps gateway >/dev/null
docker compose exec -T gateway nginx -s reload >/dev/null 2>&1 || true

ready=0
for _ in $(seq 1 30); do
  if curl -fsS -m 2 http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" -ne 1 ]]; then
  echo "STB gateway/core failed health check within 30s after DB swap" >&2
  exit 1
fi

docker compose --profile tunnel up -d --no-deps tunnel >/dev/null
