#!/usr/bin/env bash
#
# Checks the server and its containers, and tells ALERT_WEBHOOK_URL when something
# needs attention. Run every five minutes by cron, as the deploy user, from the
# infrastructure/vps folder:
#
#   */5 * * * *  cd /home/deploy/caelens/infrastructure/vps && ./scripts/host-health.sh >> /home/deploy/health.log 2>&1
#
#   ./scripts/host-health.sh --print       show what it finds, send nothing
#   ./scripts/host-health.sh --self-test   check its own decisions (needs no server)
#
# It checks: disk, memory, CPU load, that every container is running and healthy,
# database connections, that a fresh backup exists, that the certificate is not about
# to expire, and whether a reboot is waiting after a security update.
#
# It says a problem once, says again if it gets worse, reminds once a day while it
# lasts, and says when it is over. A check that cried wolf every five minutes would
# be switched off within a week.
#
# This looks at the server from the inside. It cannot tell you the server is down:
# for that, point an outside uptime checker (UptimeRobot, Better Stack) at
# https://<api host>/api/v1/health/live.

set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=lib-alert.sh
. ./scripts/lib-alert.sh

STATE="${HEALTH_STATE:-$HOME/.caelens-health.state}"
REMIND_SECONDS="${REMIND_SECONDS:-86400}"
BACKUP_DIR="${BACKUP_LOCAL_DIR:-$HOME/caelens-backups}"
SSL_CERT="${SSL_CERT:-/etc/caelens/ssl/fullchain.pem}"

PROBLEMS=()
note() { PROBLEMS+=("$1|$2|$3"); } # key | severity (1 or 2) | message

# --- Deciding what to say ------------------------------------------------------
# prev_file lines: key|severity|when_last_said     now_file lines: key|severity|message
# Prints what to say, and writes the new state to out_file.
decide() { # prev_file now_file out_file now_epoch
  local prev="$1" cur="$2" out="$3" now="$4"
  : > "$out"
  awk -F'|' -v now="$now" -v remind="$REMIND_SECONDS" -v out="$out" -v prevfile="$prev" '
    FILENAME==prevfile { psev[$1]=$2; pwhen[$1]=$3; next }
    {
      key=$1; sev=$2; msg=$3
      seen[key]=1
      if (!(key in psev))          { print "NEW|" key "|" sev "|" msg;      when=now }
      else if (sev+0 > psev[key]+0){ print "WORSE|" key "|" sev "|" msg;    when=now }
      else if (now - pwhen[key] >= remind) { print "STILL|" key "|" sev "|" msg; when=now }
      else                          { when=pwhen[key] }
      print key "|" sev "|" when >> out
    }
    END { for (k in psev) if (!(k in seen)) print "OVER|" k "|0|" }
  ' "$prev" "$cur"
}

# --- Checks ---------------------------------------------------------------------
check_disk() {
  local used level
  used="$(df -P / | awk 'NR==2{gsub("%","",$5); print $5}')"
  level="$(level_high "$used" 80 90)"
  [ "$level" -gt 0 ] && note disk "$level" "Disk is ${used}% full."
}

check_memory() {
  local total avail used level
  total="$(awk '/MemTotal/{print $2}' /proc/meminfo)"
  avail="$(awk '/MemAvailable/{print $2}' /proc/meminfo)"
  used="$(awk -v t="$total" -v a="$avail" 'BEGIN{printf "%d", (t-a)*100/t}')"
  level="$(level_high "$used" 80 90)"
  [ "$level" -gt 0 ] && note memory "$level" "Memory is ${used}% in use."
}

check_load() {
  local cores load pct level
  cores="$(nproc)"
  load="$(awk '{print $2}' /proc/loadavg)" # the five-minute average
  pct="$(awk -v l="$load" -v c="$cores" 'BEGIN{printf "%d", l*100/c}')"
  level="$(level_high "$pct" 100 200)"
  [ "$level" -gt 0 ] && note load "$level" "CPU load is ${pct}% of capacity over five minutes (load ${load} on ${cores} cores)."
}

check_containers() {
  local svc id state health
  for svc in postgres api web nginx; do
    id="$(docker compose ps -q "$svc" 2>/dev/null)"
    if [ -z "$id" ]; then note "container-$svc" 2 "The $svc container does not exist."; continue; fi
    state="$(docker inspect --format '{{.State.Status}}' "$id" 2>/dev/null || echo unknown)"
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id" 2>/dev/null || echo unknown)"
    if [ "$state" != running ]; then
      note "container-$svc" 2 "The $svc container is $state."
    elif [ "$health" != healthy ]; then
      note "container-$svc" 2 "The $svc container is running but reports $health."
    fi
  done
}

check_database() {
  local user pass max now pct level
  user="$(envget POSTGRES_USER)"; user="${user:-caelens_owner}"
  now="$(docker compose exec -T postgres psql -U "$user" -d postgres -Atc 'SELECT count(*) FROM pg_stat_activity' 2>/dev/null)"
  max="$(docker compose exec -T postgres psql -U "$user" -d postgres -Atc 'SHOW max_connections' 2>/dev/null)"
  pass=0
  [ -n "$now" ] && [ -n "$max" ] && pass=1
  if [ "$pass" -ne 1 ]; then note database 2 "Could not ask the database how many connections it has."; return; fi
  pct="$(awk -v n="$now" -v m="$max" 'BEGIN{printf "%d", n*100/m}')"
  level="$(level_high "$pct" 70 90)"
  [ "$level" -gt 0 ] && note db-connections "$level" "The database has $now of $max connections in use (${pct}%)."
}

check_backup() {
  local newest age_h level
  newest="$(find "$BACKUP_DIR" -maxdepth 1 -name '*.gpg' -printf '%T@\n' 2>/dev/null | sort -n | tail -1)"
  if [ -z "$newest" ]; then note backup 2 "There is no backup in $BACKUP_DIR."; return; fi
  age_h="$(awk -v n="$newest" -v t="$(date +%s)" 'BEGIN{printf "%d", (t-n)/3600}')"
  level="$(level_high "$age_h" 26 50)"
  [ "$level" -gt 0 ] && note backup "$level" "The newest backup is ${age_h} hours old."
}

check_certificate() {
  local end days level
  [ -r "$SSL_CERT" ] || { note certificate 1 "Cannot read the certificate at $SSL_CERT."; return; }
  end="$(openssl x509 -enddate -noout -in "$SSL_CERT" 2>/dev/null | cut -d= -f2)"
  days="$(awk -v e="$(date -d "$end" +%s 2>/dev/null)" -v t="$(date +%s)" 'BEGIN{printf "%d", (e-t)/86400}')"
  level="$(level_low "$days" 21 7)"
  [ "$level" -gt 0 ] && note certificate "$level" "The origin certificate expires in ${days} days."
}

check_reboot() {
  [ -e /var/run/reboot-required ] && note reboot 1 "A security update is waiting for a restart of the server."
}

# --- Self-test: the decisions, with made-up inputs -------------------------------
self_test() {
  local fails=0 t
  t="$(mktemp -d)"
  ok() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1: wanted [$3] got [$2]"; fails=$((fails+1)); fi; }

  echo "levels"
  ok "disk 50% is fine"          "$(level_high 50 80 90)" 0
  ok "disk 80% warns"            "$(level_high 80 80 90)" 1
  ok "disk 95% is critical"      "$(level_high 95 80 90)" 2
  ok "21 days left warns"        "$(level_low 21 21 7)"   1
  ok "6 days left is critical"   "$(level_low 6 21 7)"    2
  ok "60 days left is fine"      "$(level_low 60 21 7)"   0

  echo "telling you once, not every five minutes"
  : > "$t/prev"; printf 'disk|1|Disk is 82%% full.\n' > "$t/now"
  ok "a new problem is said"     "$(decide "$t/prev" "$t/now" "$t/out" 1000 | cut -d'|' -f1-3)" "NEW|disk|1"
  cp "$t/out" "$t/prev"
  ok "the same problem is quiet" "$(decide "$t/prev" "$t/now" "$t/out" 1300 | wc -l | tr -d ' ')" 0
  printf 'disk|2|Disk is 93%% full.\n' > "$t/now"
  ok "getting worse is said"     "$(decide "$t/prev" "$t/now" "$t/out" 1600 | cut -d'|' -f1-3)" "WORSE|disk|2"
  cp "$t/out" "$t/prev"
  ok "a reminder after a day"    "$(decide "$t/prev" "$t/now" "$t/out" 100000 | cut -d'|' -f1-3)" "STILL|disk|2"
  cp "$t/out" "$t/prev"; : > "$t/now"
  ok "it saying when it is over" "$(decide "$t/prev" "$t/now" "$t/out" 100100 | cut -d'|' -f1-2)" "OVER|disk"
  ok "and then silence"          "$(cat "$t/out" | wc -l | tr -d ' ')" 0

  rm -rf "$t"
  if [ "$fails" -eq 0 ]; then echo "All checks passed."; else echo "$fails failed."; return 1; fi
}

# --- Main ------------------------------------------------------------------------
case "${1:-}" in
  --self-test) self_test; exit $? ;;
esac

check_disk; check_memory; check_load; check_containers; check_database
check_backup; check_certificate; check_reboot

mkdir -p "$(dirname "$STATE")"; touch "$STATE"
NOW_FILE="$(mktemp)"; OUT_FILE="$(mktemp)"
for p in "${PROBLEMS[@]:-}"; do [ -n "$p" ] && printf '%s\n' "$p" >> "$NOW_FILE"; done

if [ "${1:-}" = "--print" ]; then
  echo "Found $(wc -l < "$NOW_FILE" | tr -d ' ') problem(s):"; cat "$NOW_FILE"
  rm -f "$NOW_FILE" "$OUT_FILE"; exit 0
fi

SAY="$(decide "$STATE" "$NOW_FILE" "$OUT_FILE" "$(date +%s)")"
if [ -n "$SAY" ]; then
  MSG="CAELENS server ($(hostname)):"
  while IFS='|' read -r kind key sev msg; do
    case "$kind" in
      NEW)   MSG+=$'\n'"$(sev_name "$sev"): $msg" ;;
      WORSE) MSG+=$'\n'"WORSE, now $(sev_name "$sev"): $msg" ;;
      STILL) MSG+=$'\n'"Still $(sev_name "$sev"): $msg" ;;
      OVER)  MSG+=$'\n'"Back to normal: $key" ;;
    esac
  done <<< "$SAY"
  notify "$MSG"
fi

cp "$OUT_FILE" "$STATE"; rm -f "$NOW_FILE" "$OUT_FILE"
