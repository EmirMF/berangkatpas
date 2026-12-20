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
FAILBACK_STABLE_CHECKS="${FAILBACK_STABLE_CHECKS:-2}"
LOG_FILE="${LOG_FILE:-/var/log/bp-guard.log}"
LAST_SYNC_FILE="${LAST_SYNC_FILE:-/var/tmp/bp-last-sync}"
FAILBACK_STREAK_FILE="${FAILBACK_STREAK_FILE:-/var/tmp/bp-stb-streak}"
LOCK_FILE="${LOCK_FILE:-/var/lock/bp-guard.lock}"

if ! [[ "$FAILBACK_STABLE_CHECKS" =~ ^[1-9][0-9]*$ ]]; then
  FAILBACK_STABLE_CHECKS=2
fi

if command -v flock >/dev/null 2>&1; then
  mkdir -p "$(dirname "$LOCK_FILE")" 2>/dev/null || true
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    exit 0
  fi
else
  LOCK_DIR="${LOCK_DIR:-/tmp/bp-guard.lock}"
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    exit 0
  fi
  trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT
fi

LAST_ERR=""

log() {
  local ts
  ts="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
  echo "[$ts] $*" >> "$LOG_FILE"
  if [[ -f "$LOG_FILE" ]] && [[ "$(wc -l < "$LOG_FILE")" -gt 500 ]]; then
    tail -n 300 "$LOG_FILE" > "${LOG_FILE}.tmp" && mv -f "${LOG_FILE}.tmp" "$LOG_FILE"
  fi
}

fmt_err() {
  local msg="$1"
  msg="${msg//$'\r'/ }"
  msg="${msg//$'\n'/ }"
  msg="$(printf '%s' "$msg" | sed -E 's/[[:space:]]+/ /g; s/^ //; s/ $//')"
  if [[ "${#msg}" -gt 240 ]]; then
    printf '...%s' "${msg: -237}"
  else
    printf '%s' "$msg"
  fi
}

HEALTH_SSH_OPTS=(
  -i "$SSH_KEY"
  -o BatchMode=yes
  -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout=8
  -o ServerAliveInterval=6
  -o ServerAliveCountMax=2
)

OP_SSH_OPTS=(
  -C
  -i "$SSH_KEY"
  -o BatchMode=yes
  -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout=12
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=6
)

stb_health_ssh() {
  ssh -n "${HEALTH_SSH_OPTS[@]}" "$STB_HOST" "$@"
}

stb_op_ssh() {
  ssh -n "${OP_SSH_OPTS[@]}" "$STB_HOST" "$@"
}

stb_scp() {
  local attempt
  for attempt in 1 2; do
    if scp -q "${OP_SSH_OPTS[@]}" "$@"; then
      return 0
    fi
    [[ "$attempt" -eq 1 ]] && sleep 2
  done
  return 1
}

vps_compose() {
  (cd "$VPS_PROJ" && docker compose "$@")
}

vps_tunnel_on() {
  vps_compose --profile tunnel ps -q --status running tunnel 2>/dev/null | grep -q .
}

vps_healthy() {
  curl -fsS -m 4 http://127.0.0.1:8080/api/health >/dev/null 2>&1
}

stb_healthy() {
  stb_health_ssh "curl -fsS -m 4 http://127.0.0.1:8080/api/health >/dev/null" 2>/dev/null
}

stb_ensure_tunnel_stopped() {
  stb_op_ssh "cd '$STB_PROJ' && if [ -n \"\$(docker compose --profile tunnel ps -q --status running tunnel 2>/dev/null)\" ]; then docker compose --profile tunnel stop tunnel >/dev/null && echo STOPPED; fi" 2>/dev/null
}

read_streak() {
  local val="0"
  if [[ -f "$FAILBACK_STREAK_FILE" ]]; then
    val="$(cat "$FAILBACK_STREAK_FILE" 2>/dev/null || echo 0)"
  fi
  if ! [[ "$val" =~ ^[0-9]+$ ]]; then
    val=0
  fi
  echo "$val"
}

set_streak() {
  echo "$1" > "$FAILBACK_STREAK_FILE" 2>/dev/null || true
}

restore_vps_db() {
  local src_file="$1"
  local err=""
  if [[ ! -s "$src_file" ]]; then
    LAST_ERR="empty snapshot file from STB"
    return 1
  fi
  if ! err="$(vps_compose stop -t 5 core 2>&1)"; then
    LAST_ERR="vps stop core: $(fmt_err "$err")"
    return 1
  fi
  if ! err="$(vps_compose cp "$src_file" core:/data/incoming.db 2>&1)"; then
    LAST_ERR="vps cp db: $(fmt_err "$err")"
    vps_compose up -d --no-deps core >/dev/null 2>&1 || true
    return 1
  fi
  if ! err="$(vps_compose run --rm --no-deps -u root --entrypoint sh core -c \
    'mv -f /data/incoming.db /data/berangkatpas.db && rm -f /data/berangkatpas.db-wal /data/berangkatpas.db-shm && chown node:node /data/berangkatpas.db' 2>&1)"; then
    LAST_ERR="vps swap db: $(fmt_err "$err")"
    vps_compose up -d --no-deps core >/dev/null 2>&1 || true
    return 1
  fi
  if ! err="$(vps_compose up -d --no-deps core 2>&1)"; then
    LAST_ERR="vps start core: $(fmt_err "$err")"
    return 1
  fi
  vps_compose up -d --no-deps gateway >/dev/null 2>&1 || true
  vps_compose exec -T gateway nginx -s reload >/dev/null 2>&1 || true

  local i
  for i in $(seq 1 20); do
    if vps_healthy; then
      return 0
    fi
    sleep 1
  done
  LAST_ERR="vps gateway/core unhealthy within 20s after DB restore"
  return 1
}

sync_stb_to_vps() {
  local tmp_gz="/tmp/bp-from-stb.db.gz"
  local tmp_db="/tmp/bp-from-stb.db"
  local err=""
  LAST_ERR=""
  rm -f "$tmp_gz" "$tmp_db"
  if ! err="$(stb_op_ssh "
    set -eu
    cd '$STB_PROJ'
    docker compose exec -T core rm -f /data/backup.db
    docker compose exec -T core node scripts/backup.js /data/backup.db >/dev/null
    docker compose cp core:/data/backup.db /tmp/bp-from-stb.db >/dev/null
    gzip -9 -f /tmp/bp-from-stb.db
  " 2>&1)"; then
    LAST_ERR="stb snapshot: $(fmt_err "$err")"
    return 1
  fi
  if ! err="$(stb_scp "$STB_HOST:/tmp/bp-from-stb.db.gz" "$tmp_gz" 2>&1)"; then
    LAST_ERR="scp from stb: $(fmt_err "$err")"
    rm -f "$tmp_gz"
    return 1
  fi
  stb_op_ssh "rm -f /tmp/bp-from-stb.db.gz" >/dev/null 2>&1 || true
  if ! err="$(gzip -dc "$tmp_gz" > "$tmp_db" 2>&1)"; then
    LAST_ERR="gunzip from stb: $(fmt_err "$err")"
    rm -f "$tmp_gz" "$tmp_db"
    return 1
  fi
  rm -f "$tmp_gz"
  if ! restore_vps_db "$tmp_db"; then
    rm -f "$tmp_db"
    return 1
  fi
  rm -f "$tmp_db"
  date +%s > "$LAST_SYNC_FILE"
  return 0
}

failback_vps_to_stb() {
  local tmp_db="/tmp/bp-to-stb.db"
  local tmp_gz="/tmp/bp-to-stb.db.gz"
  local err=""
  LAST_ERR=""
  rm -f "$tmp_db" "$tmp_gz"

  # 0. Pre-flight check before stopping VPS tunnel
  if ! vps_healthy; then
    LAST_ERR="vps gateway/core unhealthy before failback"
    return 1
  fi

  # 1. Ensure STB tunnel is stopped first so no split-brain occurs while copying
  if ! err="$(stb_op_ssh "cd '$STB_PROJ' && if [ -n \"\$(docker compose --profile tunnel ps -q --status running tunnel 2>/dev/null)\" ]; then docker compose --profile tunnel stop tunnel >/dev/null; fi" 2>&1)"; then
    LAST_ERR="stb stop tunnel: $(fmt_err "$err")"
    return 1
  fi

  # 2. Stop VPS tunnel so no new writes land on VPS during snapshot
  if ! err="$(vps_compose --profile tunnel stop tunnel 2>&1)"; then
    LAST_ERR="vps stop tunnel: $(fmt_err "$err")"
    return 1
  fi

  # 3. Consistent snapshot from VPS core + gzip compress to minimize transfer over lossy Tailscale
  if ! err="$(vps_compose exec -T core rm -f /data/backup.db 2>&1)"; then
    LAST_ERR="vps rm backup.db: $(fmt_err "$err")"
    return 1
  fi
  if ! err="$(vps_compose exec -T core node scripts/backup.js /data/backup.db 2>&1)"; then
    LAST_ERR="vps backup.js: $(fmt_err "$err")"
    return 1
  fi
  if ! err="$(vps_compose cp core:/data/backup.db "$tmp_db" 2>&1)"; then
    LAST_ERR="vps cp backup.db: $(fmt_err "$err")"
    return 1
  fi
  if [[ ! -s "$tmp_db" ]]; then
    LAST_ERR="vps snapshot file is empty"
    return 1
  fi
  if ! err="$(gzip -9 -c "$tmp_db" > "$tmp_gz" 2>&1)"; then
    LAST_ERR="vps gzip backup: $(fmt_err "$err")"
    rm -f "$tmp_db" "$tmp_gz"
    return 1
  fi

  # 4. Copy compressed snapshot to STB
  if ! err="$(stb_scp "$tmp_gz" "$STB_HOST:/tmp/bp-to-stb.db.gz" 2>&1)"; then
    LAST_ERR="scp to stb: $(fmt_err "$err")"
    rm -f "$tmp_db" "$tmp_gz"
    return 1
  fi

  # 5. Swap DB on STB via tiny local script (avoids large SSH command packet over lossy Tailscale)
  if ! err="$(stb_op_ssh "'$STB_PROJ/deploy/failover/stb-restore.sh' /tmp/bp-to-stb.db.gz '$STB_PROJ'" 2>&1)"; then
    LAST_ERR="stb restore/start: $(fmt_err "$err")"
    rm -f "$tmp_db" "$tmp_gz"
    return 1
  fi

  rm -f "$tmp_db" "$tmp_gz"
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
  sleep 5
done

# CASE 1: STB DOWN -> Activate VPS tunnel (auto-failover)
if [[ "$STB_OK" -eq 0 ]]; then
  set_streak 0
  if ! vps_tunnel_on; then
    log "FAILOVER_ACTIVATED: STB unreachable after 3 checks; starting VPS tunnel"
    vps_compose up -d --no-deps core gateway >/dev/null 2>&1 || true
    if err="$(vps_compose --profile tunnel up -d --no-deps tunnel 2>&1)"; then
      log "FAILOVER_READY: VPS tunnel is now serving traffic"
    else
      log "FAILOVER_ERROR: Failed to start VPS tunnel ($(fmt_err "$err"))"
    fi
  fi
  exit 0
fi

# CASE 2: STB RECOVERED while VPS tunnel is ON -> Stabilize + Auto-failback + push DB back
if vps_tunnel_on; then
  # Immediately stop any auto-started STB tunnel so it does not serve stale DB alongside VPS
  if [[ "$(stb_ensure_tunnel_stopped || true)" == "STOPPED" ]]; then
    log "SPLIT_BRAIN_PREVENTED: Stopped auto-started STB tunnel while VPS is serving"
  fi

  STREAK=$(( $(read_streak) + 1 ))
  set_streak "$STREAK"

  if [[ "$STREAK" -lt "$FAILBACK_STABLE_CHECKS" ]]; then
    log "FAILBACK_PENDING: STB healthy (${STREAK}/${FAILBACK_STABLE_CHECKS}); holding traffic on VPS until stable"
    exit 0
  fi

  START_TS="$(date +%s)"
  log "FAILBACK_STARTED: STB stable (${STREAK}/${FAILBACK_STABLE_CHECKS}); syncing VPS DB back to STB"
  if failback_vps_to_stb; then
    set_streak 0
    ELAPSED=$(( $(date +%s) - START_TS ))
    log "FAILBACK_COMPLETED: STB restored with latest VPS DB and serving traffic in ${ELAPSED}s; VPS tunnel stopped"
  else
    set_streak 0
    log "FAILBACK_ERROR: Sync to STB failed (${LAST_ERR:-unknown}); stopping STB tunnel and restarting VPS tunnel"
    stb_ensure_tunnel_stopped >/dev/null 2>&1 || true
    vps_compose --profile tunnel up -d --no-deps tunnel >/dev/null 2>&1 || true
  fi
  exit 0
fi

# CASE 3: NORMAL MODE (STB up, VPS standby) -> Periodic DB sync
set_streak 0
NOW_TS="$(date +%s)"
LAST_TS=0
if [[ -f "$LAST_SYNC_FILE" ]]; then
  LAST_TS="$(cat "$LAST_SYNC_FILE" 2>/dev/null || echo 0)"
fi
if ! [[ "$LAST_TS" =~ ^[0-9]+$ ]]; then
  LAST_TS=0
fi

if [[ $((NOW_TS - LAST_TS)) -ge "$SYNC_INTERVAL_SEC" ]]; then
  if sync_stb_to_vps; then
    log "SYNC_OK: Pulled consistent SQLite snapshot from STB to VPS"
  else
    log "SYNC_ERROR: Failed to pull SQLite snapshot from STB (${LAST_ERR:-unknown})"
  fi
fi
