#!/usr/bin/env bash
# Load a dump.sh folder into a FRESH database on this server. WIPES the current DB here.
#   load.sh <dump-dir>                  trial: cron jobs restored but left INACTIVE
#   load.sh <dump-dir> --activate-cron  cut-over: the jobs listed in <dump-dir>/active_jobs.txt run
# Steps: stop stack → wipe data dir → db + auth (auth creates its schema) → stop auth →
# roles/schema/data (restore.sh) → post-restore.sql (functions URL) + cron jobs → start all → exact counts.
set -euo pipefail
K=${K:-/opt/almahajja-db}
D="$(cd "${1:?dump folder}" && pwd)"; ACT=${2:-}
# shellcheck disable=SC1091
. "$K/server/services.sh"
cd "$K/stack"
DC="docker compose -p almdb"
PSQL="$DC exec -T db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres"
wait_healthy() { for _ in $(seq 1 60); do [ "$($DC ps "$1" --format '{{.Health}}')" = healthy ] && return 0; sleep 3; done; echo "$1 not healthy"; return 1; }

echo "== fresh database"
$DC down
rm -rf volumes/db/data
$DC up -d db auth; wait_healthy db || exit 1; wait_healthy auth || exit 1
$DC stop auth

echo "== restore"
STACK="$K/stack" bash "$K/restore.sh" "$D"

echo "== post-restore (functions URL inside the DB) + cron jobs"
$DC exec -T db psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres \
  -c "set restore.fn_base = 'http://api-gw:8000/functions/v1'" -f - < "$K/post-restore.sql"
$PSQL < "$D/cron_jobs.sql" > /dev/null
$PSQL -qc "update cron.job set active = false"
if [ "$ACT" = --activate-cron ]; then
  [ -s "$D/active_jobs.txt" ] || { echo "no $D/active_jobs.txt"; exit 1; }
  while read -r j || [ -n "$j" ]; do [ -n "$j" ] && $PSQL -qc "select cron.alter_job(jobid, active := true) from cron.job where jobname = '$j'" </dev/null >/dev/null; done < "$D/active_jobs.txt"
fi
$PSQL -At -c "select 'cron jobs: '||count(*)||' total, '||count(*) filter (where active)||' active' from cron.job"

echo "== start"
$DC up -d $SERVICES
$DC config --services | grep -qx front && $DC up -d front
for s in $SERVICES; do [ "$s" = mail-templates ] || wait_healthy "$s" 2>/dev/null || true; done

echo "== exact counts vs dump"
node "$K/verify-counts.mjs" sql "$D/data.sql" > /tmp/vc.sql
$DC exec -T db psql -U supabase_admin -d postgres -At -F $'\t' < /tmp/vc.sql > /tmp/vc.tsv
node "$K/verify-counts.mjs" check "$D/data.sql" /tmp/vc.tsv
echo "load OK"
