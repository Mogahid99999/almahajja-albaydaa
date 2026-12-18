#!/usr/bin/env bash
# Restore a dump.sh folder into the self-hosted Supabase DB on the DB VPS.
# Run ON the DB VPS:  ./restore.sh /path/to/<date>-full
# Uses the db container of the compose stack (service name: db).
set -euo pipefail
K="$(cd "$(dirname "$0")" && pwd)"
D="$(cd "${1:?dump folder}" && pwd)"
cd "${STACK:-/opt/almahajja-db/stack}"
PSQL="docker compose -p almdb exec -T db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres"
$PSQL < "$D/roles.sql"
$PSQL < "$D/schema.sql"
# replica mode: no triggers fire (no push fan-out, no webhooks) while loading
if command -v node >/dev/null; then node "$K/filter-data.mjs" "$D/data.sql" /tmp/data.f.sql
else docker run --rm -v "$K":/k:ro -v "$D":/d:ro -v /tmp:/tmp node:22-alpine node /k/filter-data.mjs /d/data.sql /tmp/data.f.sql; fi
{ echo "set session_replication_role = replica;"; cat /tmp/data.f.sql; } | $PSQL
# point the push pipeline at the new functions URL (see README §6)
echo "Now run post-restore.sql, then compare counts with $D/counts.txt"
