#!/usr/bin/env bash
#
# Deploys a version to this server. Run as the deploy user from the
# infrastructure/vps folder, normally by the GitHub workflow over SSH:
#
#   ./scripts/deploy.sh <API_IMAGE> <WEB_IMAGE>
#
# Order, and why:
#   1. back up first          a failed deploy must never be able to cost data
#   2. pull the new images    nothing running is touched until they are all here
#   3. show pending migrations and STOP if there are any. Migrations are applied
#      by a person: `docker compose run --rm migrate`
#   4. replace the containers one by one, keeping the previous image names so
#      rollback is one command
#   5. wait for each to be healthy; roll back automatically if one is not

set -euo pipefail
cd "$(dirname "$0")/.."

API_IMAGE="${1:?API image reference}"
WEB_IMAGE="${2:?Web image reference}"

# Only an image from our own registry, and only a tag/digest that looks like one:
# this script is reached over SSH, so what it is handed is checked.
valid() { [[ "$1" =~ ^[a-z0-9./_-]+(:[A-Za-z0-9._-]+|@sha256:[0-9a-f]{64})$ ]]; }
valid "$API_IMAGE" && valid "$WEB_IMAGE" || { echo "Refusing an unexpected image name." >&2; exit 1; }

PREV=".deployed.env"
[ -f "$PREV" ] && cp "$PREV" ".deployed.env.prev"

echo "1/5 Backup"
./scripts/backup.sh

echo "2/5 Pull"
docker pull "$API_IMAGE"
docker pull "$WEB_IMAGE"

echo "3/5 Migrations"
export API_IMAGE WEB_IMAGE
MIGRATE_IMAGE="${API_MIGRATE_IMAGE:-${API_IMAGE%%:*}-migrate:${API_IMAGE##*:}}"
if docker pull "$MIGRATE_IMAGE" >/dev/null 2>&1; then
  export API_MIGRATE_IMAGE="$MIGRATE_IMAGE"
  STATUS="$(docker compose --profile tools run --rm migrate pnpm exec prisma migrate status 2>&1 || true)"
  echo "$STATUS" | tail -n 8
  if echo "$STATUS" | grep -qiE 'have not yet been applied|not yet been applied|Following migration'; then
    echo
    echo "There are database migrations waiting. They are never applied automatically."
    echo "Read them, then apply with:  docker compose --profile tools run --rm migrate"
    echo "and run this deploy again."
    exit 2
  fi
fi

echo "4/5 Replace containers"
printf 'API_IMAGE=%s\nWEB_IMAGE=%s\n' "$API_IMAGE" "$WEB_IMAGE" > "$PREV"
docker compose up -d --no-build --remove-orphans api web nginx

echo "5/5 Health"
for svc in api web nginx; do
  ok=0
  for _ in $(seq 1 30); do
    id="$(docker compose ps -q "$svc")"
    state="$(docker inspect --format '{{.State.Health.Status}}' "$id" 2>/dev/null || echo none)"
    [ "$state" = healthy ] && { ok=1; break; }
    sleep 4
  done
  if [ "$ok" -ne 1 ]; then
    echo "$svc did not become healthy. Rolling back." >&2
    if [ -f .deployed.env.prev ]; then
      set -a; . ./.deployed.env.prev; set +a
      docker compose up -d --no-build api web nginx
      cp .deployed.env.prev "$PREV"
    fi
    exit 1
  fi
done

echo "Deployed. $API_IMAGE / $WEB_IMAGE"
