#!/usr/bin/env bash
#
# Back up a CAELENS database, and prove the backup restores.
#
#   SOURCE_DATABASE_URL   the database to back up
#   SCRATCH_DATABASE_URL  an empty database to restore into, then discard
#   BACKUP_DIR            where to write the dump (default: ./backups)
#
# A backup nobody has restored is a hope, not a backup. So this does both, every
# time: it dumps the source, restores the dump into a scratch database, and
# compares row counts table by table. It fails loudly on any difference, and
# only then is the dump worth keeping.
#
# Requires pg_dump, pg_restore and psql at least as new as the source server.
# In CI these come from the postgres image; locally from your installation.

set -euo pipefail

: "${SOURCE_DATABASE_URL:?Set SOURCE_DATABASE_URL to the database to back up}"
: "${SCRATCH_DATABASE_URL:?Set SCRATCH_DATABASE_URL to an empty database to restore into}"

BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

# Prisma-style URLs carry ?schema=public, which libpq rejects as an unknown
# parameter. Strip it for the command-line tools.
strip_schema() { printf '%s' "$1" | sed -E 's/[?&]schema=[^&]*//'; }
SOURCE="$(strip_schema "$SOURCE_DATABASE_URL")"
SCRATCH="$(strip_schema "$SCRATCH_DATABASE_URL")"

if [ "$SOURCE" = "$SCRATCH" ]; then
  echo "SOURCE and SCRATCH are the same database. Refusing: the restore would overwrite it." >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DUMP="$BACKUP_DIR/caelens-$STAMP.dump"

# Tables whose contents matter most. A mismatch in any of them means the
# backup is missing something a customer or the accounts depend on.
TABLES=(
  users
  addresses
  orders
  order_items
  order_events
  inventory_reservations
  inventory_movements
  payments
  refunds
  webhook_events
  products
  product_variants
  supplier_payables
  supplier_settlements
  returns
  audit_logs
)

echo "→ Dumping source to $DUMP"
# Custom format: compressed, and restorable table by table if ever needed.
# --no-owner/--no-privileges so it restores under whatever role does the
# restoring, which is rarely the role that owned production.
pg_dump --format=custom --no-owner --no-privileges --file="$DUMP" "$SOURCE"

BYTES=$(wc -c < "$DUMP" | tr -d ' ')
echo "  $BYTES bytes"

echo "→ Restoring into the scratch database"
# --clean --if-exists makes a rerun against the same scratch database work.
# --exit-on-error so a partial restore is a failure, not a warning in a log.
pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error \
  --dbname="$SCRATCH" "$DUMP"

echo "→ Comparing row counts"
count() {
  psql --no-psqlrc --tuples-only --no-align --quiet --dbname="$1" \
    --command="SELECT count(*) FROM \"$2\"" 2>/dev/null || echo "missing"
}

FAILED=0
printf '  %-24s %10s %10s\n' TABLE SOURCE RESTORED
for table in "${TABLES[@]}"; do
  a="$(count "$SOURCE" "$table")"
  b="$(count "$SCRATCH" "$table")"
  marker=""
  if [ "$a" != "$b" ]; then
    marker="  ← MISMATCH"
    FAILED=1
  fi
  printf '  %-24s %10s %10s%s\n' "$table" "$a" "$b" "$marker"
done

# The migration history must survive too, or the restored database cannot be
# migrated forward and is a dead end.
a="$(count "$SOURCE" _prisma_migrations)"
b="$(count "$SCRATCH" _prisma_migrations)"
printf '  %-24s %10s %10s%s\n' "_prisma_migrations" "$a" "$b" "$([ "$a" = "$b" ] || echo '  ← MISMATCH')"
[ "$a" = "$b" ] || FAILED=1

if [ "$FAILED" -ne 0 ]; then
  echo "✗ The restored copy does not match the source. Do not rely on $DUMP." >&2
  exit 1
fi

echo "✓ Backup verified: $DUMP restores with every row accounted for."
echo "$DUMP"
