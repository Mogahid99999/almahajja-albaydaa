#!/usr/bin/env bash
# Restore a dump.sh folder into the self-hosted Supabase DB on the DB VPS.
# Run ON the DB VPS:  ./restore.sh /path/to/<date>-full
# Uses the db container of the compose stack (service name: db).
set -euo pipefail
D="${1:?dump folder}"
PSQL="docker compose exec -T db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres"
$PSQL < "$D/roles.sql"
$PSQL < "$D/schema.sql"
# replica mode: no triggers fire (no push fan-out, no webhooks) while loading
node "$(dirname "$0")/filter-data.mjs" "$D/data.sql" /tmp/data.f.sql
{ echo "set session_replication_role = replica;"; cat /tmp/data.f.sql; } | $PSQL
# point the push pipeline at the new functions URL (see README §6)
echo "Now run post-restore.sql, then compare counts with $D/counts.txt"
