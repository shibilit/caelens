#!/usr/bin/env bash
#
# Looks back over the last hour for the kinds of activity worth a person's attention,
# and tells ALERT_WEBHOOK_URL only when there is some. Run hourly by cron, as the
# deploy user, from the infrastructure/vps folder:
#
#   5 * * * *  cd /home/deploy/caelens/infrastructure/vps && ./scripts/security-digest.sh >> /home/deploy/digest.log 2>&1
#
#   ./scripts/security-digest.sh --print       show the findings, send nothing
#   ./scripts/security-digest.sh --self-test   check its own decisions (needs no server)
#
# From Nginx's request log (one JSON line per request, paths only, never query
# strings): addresses that probe for pages that do not exist, a burst of "slow
# down" answers, and server errors.
# From the database's audit log: accounts locked out, authenticator failures, a
# recovery code being used, or an authenticator being reset. The last three are
# reported every single time, because each of them is either you or somebody else.
#
# Quiet by design. An hourly message that says "all fine" trains you to ignore it.

set -uo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=lib-alert.sh
. ./scripts/lib-alert.sh

WINDOW_MINUTES="${DIGEST_MINUTES:-60}"
PROBE_404="${PROBE_404_THRESHOLD:-40}"        # missing pages asked for by one address
RATE_LIMITED="${RATE_LIMITED_THRESHOLD:-50}"  # "slow down" answers in all
SERVER_ERRORS="${SERVER_ERRORS_THRESHOLD:-5}" # 5xx answers in all
LOGIN_FAILURES="${LOGIN_FAILURE_THRESHOLD:-50}"
MFA_FAILURES="${MFA_FAILURE_THRESHOLD:-10}"

# --- Reading Nginx's log: lines in, findings out -----------------------------------
# Relies on the field order in nginx.conf's log_format: "ip" comes before "status".
analyse_nginx() {
  awk -v probe="$PROBE_404" -v limited="$RATE_LIMITED" -v errors="$SERVER_ERRORS" '
    {
      if (!match($0, /"ip":"[^"]*"/)) next
      ip = substr($0, RSTART + 6, RLENGTH - 7)
      if (!match($0, /"status":[0-9]+/)) next
      status = substr($0, RSTART + 9, RLENGTH - 9) + 0

      if (status == 404) missing[ip]++
      else if (status == 429) tooMany++
      else if (status >= 500) failed++
    }
    END {
      for (ip in missing)
        if (missing[ip] >= probe)
          printf "%s asked for %d pages that do not exist (probing).\n", ip, missing[ip]
      if (tooMany >= limited) printf "%d requests were told to slow down.\n", tooMany
      if (failed >= errors)   printf "%d requests ended in a server error.\n", failed
    }'
}

# --- Reading the audit log: "action|count" lines in, findings out -----------------
analyse_audit() {
  awk -F'|' -v logins="$LOGIN_FAILURES" -v mfa="$MFA_FAILURES" '
    { n[$1] = $2 + 0 }
    END {
      if (n["security.account_locked"] > 0)
        printf "%d account(s) were locked after repeated wrong passwords.\n", n["security.account_locked"]
      if (n["security.mfa_locked"] > 0)
        printf "%d authenticator step(s) were locked after repeated wrong codes.\n", n["security.mfa_locked"]
      if (n["security.mfa_recovery_code_used"] > 0)
        printf "A recovery code was used to sign in (%d time(s)). If that was not you, act now.\n", n["security.mfa_recovery_code_used"]
      if (n["security.mfa_reset"] > 0)
        printf "An authenticator was reset from the command line (%d time(s)).\n", n["security.mfa_reset"]
      if (n["security.login_failed"] >= logins)
        printf "%d wrong-password sign-ins.\n", n["security.login_failed"]
      if (n["security.mfa_failed"] >= mfa)
        printf "%d wrong authenticator codes.\n", n["security.mfa_failed"]
    }'
}

# --- Self-test ----------------------------------------------------------------------
self_test() {
  local fails=0 line i
  ok() { if [ "$2" = "$3" ]; then echo "  ok   $1"; else echo "  FAIL $1: wanted [$3] got [$2]"; fails=$((fails+1)); fi; }
  entry() { printf '{"time":"x","ip":"%s","host":"h","method":"GET","path":"/p","status":%s,"bytes":1}\n' "$1" "$2"; }

  echo "Nginx log"
  local probing quiet
  probing="$( { for i in $(seq 1 45); do entry 203.0.113.5 404; done; for i in $(seq 1 3); do entry 198.51.100.9 404; done; } | analyse_nginx)"
  ok "one address probing is named" "$probing" "203.0.113.5 asked for 45 pages that do not exist (probing)."
  quiet="$( { for i in $(seq 1 30); do entry 203.0.113.5 404; entry 198.51.100.9 200; done; } | analyse_nginx)"
  ok "a few missing pages are not an alert" "$quiet" ""
  ok "a flood of 429s is reported" "$( for i in $(seq 1 60); do entry 1.1.1.1 429; done | analyse_nginx)" "60 requests were told to slow down."
  ok "server errors are reported" "$( for i in $(seq 1 6); do entry 1.1.1.1 502; done | analyse_nginx)" "6 requests ended in a server error."
  ok "garbage lines are ignored" "$( printf 'not json\n\n{}\n' | analyse_nginx)" ""
  ok "an empty log is quiet" "$( : | analyse_nginx)" ""

  echo "audit log"
  ok "a locked account is reported" "$(printf 'security.account_locked|2\n' | analyse_audit)" "2 account(s) were locked after repeated wrong passwords."
  ok "a recovery code being used is always reported" "$(printf 'security.mfa_recovery_code_used|1\n' | analyse_audit | cut -c1-32)" "A recovery code was used to sign"
  ok "an authenticator reset is always reported" "$(printf 'security.mfa_reset|1\n' | analyse_audit | cut -c1-30)" "An authenticator was reset fro"
  ok "a handful of wrong passwords is not" "$(printf 'security.login_failed|12\nsecurity.mfa_failed|3\n' | analyse_audit)" ""
  ok "many wrong passwords is" "$(printf 'security.login_failed|80\n' | analyse_audit)" "80 wrong-password sign-ins."

  if [ "$fails" -eq 0 ]; then echo "All checks passed."; else echo "$fails failed."; return 1; fi
}

# --- Main ----------------------------------------------------------------------------
if [ "${1:-}" = "--self-test" ]; then self_test; exit $?; fi

PGU="$(envget POSTGRES_USER)"; PGU="${PGU:-caelens_owner}"
DB="$(envget POSTGRES_DB)"; DB="${DB:-caelens}"

FINDINGS="$(
  docker compose logs --no-log-prefix --since "${WINDOW_MINUTES}m" nginx 2>/dev/null | analyse_nginx
  docker compose exec -T postgres psql -U "$PGU" -d "$DB" -At -F '|' -c \
    "SELECT action, count(*) FROM audit_logs WHERE action LIKE 'security.%' AND created_at > now() - interval '${WINDOW_MINUTES} minutes' GROUP BY action" \
    2>/dev/null | analyse_audit
)"

if [ -z "$FINDINGS" ]; then
  [ "${1:-}" = "--print" ] && echo "Nothing to report in the last ${WINDOW_MINUTES} minutes."
  exit 0
fi

MSG="CAELENS security, last ${WINDOW_MINUTES} minutes ($(hostname)):"$'\n'"$FINDINGS"
if [ "${1:-}" = "--print" ]; then echo "$MSG"; else notify "$MSG"; fi
