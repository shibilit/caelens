# Shared by host-health.sh and security-digest.sh. Sourced, never run.
#
# Alerts go to ALERT_WEBHOOK_URL (a Slack or Discord incoming webhook), the same one
# the API uses for server errors, read from .env without running that file: a value
# with a space or a symbol in it would be run as a command if the file were sourced.

ENV_FILE="${ENV_FILE:-.env}"

envget() {
  grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n1 | cut -d= -f2- | sed -E "s/^['\"]|['\"]$//g"
}

# Quotes, backslashes and line breaks made safe to put inside a JSON string.
json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | awk 'BEGIN{ORS=""} NR>1{print "\\n"} {print}'
}

notify() {
  local url text
  url="${ALERT_WEBHOOK_URL:-$(envget ALERT_WEBHOOK_URL)}"
  if [ -z "$url" ]; then
    echo "(no ALERT_WEBHOOK_URL: not sent) $1"
    return 0
  fi
  text="$(json_escape "$1")"
  # `text` is Slack's field, `content` is Discord's; each ignores the other.
  curl --silent --show-error --max-time 10 -H 'Content-Type: application/json' \
    -d "{\"text\":\"$text\",\"content\":\"$text\"}" "$url" >/dev/null || echo "Could not reach the alert webhook" >&2
}

# 0 ok, 1 warning, 2 critical, from a value that gets worse as it rises.
level_high() { # value warn crit
  awk -v v="$1" -v w="$2" -v c="$3" 'BEGIN{ if (v+0 >= c+0) print 2; else if (v+0 >= w+0) print 1; else print 0 }'
}

# The same, for a value that gets worse as it falls (days left on a certificate).
level_low() { # value warn crit
  awk -v v="$1" -v w="$2" -v c="$3" 'BEGIN{ if (v+0 <= c+0) print 2; else if (v+0 <= w+0) print 1; else print 0 }'
}

sev_name() { case "$1" in 2) echo CRITICAL ;; 1) echo WARNING ;; *) echo OK ;; esac; }
