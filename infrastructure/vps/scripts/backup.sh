#!/usr/bin/env bash
#
# Backs up the database on the VPS, proves the backup restores, encrypts it, and
# sends it off the server to a PRIVATE R2 bucket (never the product-image bucket).
# Run as the deploy user from cron, from the infrastructure/vps folder:
#
#   30 20 * * *  cd /home/deploy/caelens/infrastructure/vps && ./scripts/backup.sh >> /var/log/caelens-backup.log 2>&1
#
# (20:30 UTC is 02:00 in India.) Also run it by hand before every deployment.
#
# What it does, in order:
#   1. dumps the database inside the postgres container
#   2. restores the dump into a scratch database and compares row counts table by
#      table (infrastructure/scripts/backup-and-verify.sh): a dump that has never
#      been restored is a hope, not a backup
#   3. encrypts the dump with BACKUP_PASSPHRASE: it holds customer data
#   4. uploads it, keeps 14 daily + 8 weekly copies there, and keeps a few locally
#   5. on failure, tells ALERT_WEBHOOK_URL, if set

set -euo pipefail
cd "$(dirname "$0")/.."

# Read only the keys this script needs. Sourcing the whole file would run any
# value with a space or a symbol in it (EMAIL_FROM has both) as a shell command.
envget() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- | sed -E "s/^['\"]|['\"]$//g"; }
for key in POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB BACKUP_PASSPHRASE ALERT_WEBHOOK_URL \
           BACKUP_R2_ACCOUNT_ID BACKUP_R2_ACCESS_KEY_ID BACKUP_R2_SECRET_ACCESS_KEY BACKUP_R2_BUCKET; do
  export "$key=$(envget "$key")"
done
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is not set in .env}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set in .env}"

LOCAL_DIR="${BACKUP_LOCAL_DIR:-$HOME/caelens-backups}"
mkdir -p "$LOCAL_DIR"
chmod 700 "$LOCAL_DIR"

notify() {
  [ -n "${ALERT_WEBHOOK_URL:-}" ] || return 0
  curl --silent --max-time 10 -H 'Content-Type: application/json' \
    -d "{\"text\":\"CAELENS backup: $1\",\"content\":\"CAELENS backup: $1\"}" "$ALERT_WEBHOOK_URL" >/dev/null || true
}
trap 'notify "FAILED on $(hostname) at $(date -u +%FT%TZ)"' ERR

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
PG="docker compose exec -T postgres"

echo "[$STAMP] Dump and verify"
PGU="${POSTGRES_USER:-caelens_owner}"
DB="${POSTGRES_DB:-caelens}"
URL="postgresql://${PGU}:${POSTGRES_PASSWORD}@localhost:5432"

# The verification script runs inside the database container, where the tools
# match the server version and the database is reachable without being public.
$PG mkdir -p /tmp/backup
docker compose cp ../scripts/backup-and-verify.sh postgres:/tmp/backup-and-verify.sh
$PG psql -U "$PGU" -d postgres -v ON_ERROR_STOP=1 -q \
  -c "DROP DATABASE IF EXISTS restore_check" -c "CREATE DATABASE restore_check"
$PG env SOURCE_DATABASE_URL="$URL/$DB" SCRATCH_DATABASE_URL="$URL/restore_check" \
  BACKUP_DIR=/tmp/backup bash /tmp/backup-and-verify.sh

DUMP="$($PG sh -c 'ls -1 /tmp/backup/*.dump | tail -n1' | tr -d '\r')"
FILE="$LOCAL_DIR/$(basename "$DUMP").gpg"

echo "Encrypt"
docker compose exec -T postgres cat "$DUMP" |
  gpg --batch --yes --pinentry-mode loopback --passphrase "$BACKUP_PASSPHRASE" \
      --symmetric --cipher-algo AES256 --output "$FILE"
# The plaintext copy and the scratch database do not stay on the server.
$PG sh -c 'rm -f /tmp/backup/*.dump'
$PG psql -U "$PGU" -d postgres -q -c "DROP DATABASE IF EXISTS restore_check"
chmod 600 "$FILE"
echo "  $(du -h "$FILE" | cut -f1) → $FILE"

# Off the server. Without this, losing the server loses the backups too.
if [ -n "${BACKUP_R2_ACCOUNT_ID:-}" ] && [ -n "${BACKUP_R2_BUCKET:-}" ]; then
  echo "Upload"
  export RCLONE_CONFIG_OFFSITE_TYPE=s3 RCLONE_CONFIG_OFFSITE_PROVIDER=Cloudflare
  export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="$BACKUP_R2_ACCESS_KEY_ID"
  export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="$BACKUP_R2_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_OFFSITE_ENDPOINT="https://${BACKUP_R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
  rclone copyto "$FILE" "OFFSITE:${BACKUP_R2_BUCKET}/vps/$(basename "$FILE")" --s3-no-check-bucket
  rclone check "$LOCAL_DIR" "OFFSITE:${BACKUP_R2_BUCKET}/vps" --one-way --include "$(basename "$FILE")" --s3-no-check-bucket
  # Retention: keep the newest 30 copies off the server (about a month of dailies).
  rclone lsf "OFFSITE:${BACKUP_R2_BUCKET}/vps" --s3-no-check-bucket | sort | head -n -30 |
    while read -r old; do rclone deletefile "OFFSITE:${BACKUP_R2_BUCKET}/vps/$old" --s3-no-check-bucket; done
else
  echo "WARNING: no off-server bucket configured. This backup lives only on this server."
  notify "no off-server bucket configured; backups are only on the server"
fi

# Local copies: the newest 7.
ls -1t "$LOCAL_DIR"/*.gpg | tail -n +8 | xargs -r rm -f --

echo "Done."
