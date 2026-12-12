#!/usr/bin/env bash
set -uo pipefail

ENV_FILE="${BP_GUARD_ENV:-/etc/bp-guard.env}"
if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$ENV_FILE"
fi

VPS_PROJ="${VPS_PROJ:-/opt/berangkatpas}"
STB_HOST="${STB_HOST:?STB_HOST is required in $ENV_FILE}"
STB_PROJ="${STB_PROJ:?STB_PROJ is required in $ENV_FILE}"
SSH_KEY="${SSH_KEY:-/root/.ssh/id_stb_guard}"
SYNC_INTERVAL_SEC="${SYNC_INTERVAL_SEC:-300}"
LOG_FILE="${LOG_FILE:-/var/log/bp-guard.log}"
LAST_SYNC_FILE="${LAST_SYNC_FILE:-/var/tmp/bp-last-sync}"
LOCK_DIR="${LOCK_DIR:-/tmp/bp-guard.lock}"

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  exit 0
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT

log() {
  local ts
  ts="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  echo "[$ts] $*" >> "$LOG_FILE"
  if [[ -f "$LOG_FILE" ]] && [[ "$(wc -l < "$LOG_FILE")" -gt 500 ]]; then
    tail -n 300 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv -f "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

COMMON_SSH_OPTS=(-i "$SSH_KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=5 -o ServerAliveInterval=5 -o ServerAliveCountMax=2)

stb_ssh() {
  ssh -n "${COMMON_SSH_OPTS[@]}" "$STB_HOST" "$@"
}

stb_scp() {
  scp -q "${COMMON_SSH_OPTS[@]}" "$@"
}

vps_compose() {
  (cd "$VPS_PROJ" && docker compose "$@")
}

vps_tunnel_on() {
  vps_compose --profile tunnel ps --status running tunnel 2>/dev/null | grep -q tunnel
}

stb_healthy() {
  stb_ssh "curl -fsS -m 4 http://127.0.0.1:8080/api/health >/dev/null" 2>/dev/null
}

restore_vps_db() {
  local src_file="$1"
  vps_compose stop core >/dev/null 2>&1 || return 1
  if ! vps_compose cp "$src_file" core:/data/incoming.db >/dev/null 2>&1; then
    vps_compose start core >/dev/null 2>&1 || true
    return 1
  fi
  if ! vps_compose run --rm --no-deps -u root --entrypoint sh core -c \
    'mv -f /data/incoming.db /data/berangkatpas.db && rm -f /data/berangkatpas.db-wal /data/berangkatpas.db-shm && chown node:node /data/berangkatpas.db' >/dev/null 2>&1; then
    vps_compose start core >/dev/null 2>&1 || true
    return 1
  fi
  vps_compose start core >/dev/null 2>&1
}

sync_stb_to_vps() {
  local tmp_db="/tmp/bp-from-stb.db"
  rm -f "$tmp_db"
  stb_ssh "
    set -e
    cd '$STB_PROJ'
    docker compose exec -T core rm -f /data/backup.db
    docker compose exec -T core node scripts/backup.js /data/backup.db >/dev/null
    docker compose cp core:/data/backup.db /tmp/bp-from-stb.db >/dev/null
  " 2>/dev/null || return 1
  stb_scp "$STB_HOST:/tmp/bp-from-stb.db" "$tmp_db" 2>/dev/null || return 1
  restore_vps_db "$tmp_db" || return 1
  rm -f "$tmp_db"
  date +%s > "$LAST_SYNC_FILE"
  return 0
}

failback_vps_to_stb() {
  local tmp_db="/tmp/bp-to-stb.db"
  rm -f "$tmp_db"
  # 1. Stop STB tunnel first so no split-brain occurs while copying
  stb_ssh "cd '$STB_PROJ' && docker compose --profile tunnel stop tunnel >/dev/null 2>&1 || true" 2>/dev/null || return 1
  # 2. Stop VPS tunnel so no new writes land on VPS during snapshot
  vps_compose --profile tunnel stop tunnel >/dev/null 2>&1 || return 1
  # 3. Consistent snapshot from VPS core
  vps_compose exec -T core rm -f /data/backup.db >/dev/null 2>&1 || return 1
  vps_compose exec -T core node scripts/backup.js /data/backup.db >/dev/null 2>&1 || return 1
  vps_compose cp core:/data/backup.db "$tmp_db" >/dev/null 2>&1 || return 1
  # 4. Copy snapshot to STB and atomically replace DB
  stb_scp "$tmp_db" "$STB_HOST:/tmp/bp-to-stb.db" 2>/dev/null || return 1
  stb_ssh "
    set -e
    cd '$STB_PROJ'
    docker compose stop core >/dev/null
    docker compose cp /tmp/bp-to-stb.db core:/data/incoming.db >/dev/null
    docker compose run --rm --no-deps -u root --entrypoint sh core -c \
      'mv -f /data/incoming.db /data/berangkatpas.db && rm -f /data/berangkatpas.db-wal /data/berangkatpas.db-shm && chown node:node /data/berangkatpas.db' >/dev/null
    docker compose --profile tunnel up -d >/dev/null
  " 2>/dev/null || return 1
  rm -f "$tmp_db"
  date +%s > "$LAST_SYNC_FILE"
  return 0
}

# Check STB health (3 attempts to ignore brief network blips)
STB_OK=0
for _ in 1 2 3; do
  if stb_healthy; then
    STB_OK=1
    break
  fi
  sleep 4
done

# CASE 1: STB DOWN -> Activate VPS tunnel (auto-failover)
if [[ "$STB_OK" -eq 0 ]]; then
  if ! vps_tunnel_on; then
    log "FAILOVER_ACTIVATED: STB unreachable after 3 checks; starting VPS tunnel"
    if vps_compose --profile tunnel up -d tunnel >/dev/null 2>&1; then
      log "FAILOVER_READY: VPS tunnel is now serving traffic"
    else
      log "FAILOVER_ERROR: Failed to start VPS tunnel"
    fi
  fi
  exit 0
fi

# CASE 2: STB RECOVERED while VPS tunnel is ON -> Auto-failback + push DB back
if vps_tunnel_on; then
  log "FAILBACK_STARTED: STB is healthy again; syncing VPS DB back to STB"
  if failback_vps_to_stb; then
    log "FAILBACK_COMPLETED: STB restored with latest VPS DB and serving traffic; VPS tunnel stopped"
  else
    log "FAILBACK_ERROR: Sync to STB failed; restarting VPS tunnel as safety net"
    vps_compose --profile tunnel up -d tunnel >/dev/null 2>&1 || true
  fi
  exit 0
fi

# CASE 3: NORMAL MODE (STB up, VPS standby) -> Periodic DB sync
NOW_TS="$(date +%s)"
LAST_TS=0
if [[ -f "$LAST_SYNC_FILE" ]]; then
  LAST_TS="$(cat "$LAST_SYNC_FILE" 2>/dev/null || echo 0)"
fi

if [[ $((NOW_TS - LAST_TS)) -ge "$SYNC_INTERVAL_SEC" ]]; then
  if sync_stb_to_vps; then
    log "SYNC_OK: Pulled consistent SQLite snapshot from STB to VPS"
  else
    log "SYNC_ERROR: Failed to pull SQLite snapshot from STB"
  fi
fi
