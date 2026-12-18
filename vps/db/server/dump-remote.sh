#!/usr/bin/env bash
# Dump the hosted prod DB FROM THIS SERVER (much faster than from a home PC). Read-only on prod.
# Same files as vps/db/dump.sh: roles.sql schema.sql data.sql cron_jobs.sql counts.txt.
# Usage (password never on the command line): printf '%s\n%s\n' REF PASSWORD | bash dump-remote.sh <name>
set -euo pipefail
read -r REF; read -r PW
N=${1:?name}; OUT=/opt/almahajja-db/dumps/$N; mkdir -p "$OUT"; chmod 700 /opt/almahajja-db/dumps
ENC=$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$PW")
URL="postgresql://postgres.$REF:$ENC@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres"
IMG=$(docker inspect supabase-db --format '{{.Config.Image}}')
psqlc() { docker run --rm -e PGPASSWORD="$PW" -e PGSSLMODE=require "$IMG" psql -h aws-1-ap-northeast-2.pooler.supabase.com -p 5432 -U "postgres.$REF" -d postgres -At -c "$1"; }
dump() { npx -y supabase@latest db dump --db-url "$URL" "$@"; }
t0=$(date +%s)
dump -f "$OUT/roles.sql" --role-only >/dev/null 2>&1
dump -f "$OUT/schema.sql" >/dev/null 2>&1
dump -f "$OUT/data.sql" --use-copy --data-only >/dev/null 2>"$OUT/data.err" || { tail -5 "$OUT/data.err"; echo "DATA DUMP FAILED"; exit 1; }
psqlc "select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) || case when active then '' else format(E'\nupdate cron.job set active=false where jobname=%L;', jobname) end from cron.job order by jobid" > "$OUT/cron_jobs.sql"
psqlc "select 'auth.users',count(*) from auth.users union all select 'auth.refresh_tokens',count(*) from auth.refresh_tokens union all select relname, n_live_tup from pg_stat_user_tables where schemaname='public' order by 1" > "$OUT/counts.txt"
rm -f "$OUT/data.err"
for f in roles.sql schema.sql data.sql cron_jobs.sql counts.txt; do [ -s "$OUT/$f" ] || { echo "EMPTY $f"; exit 1; }; done
[ "$(stat -c %s "$OUT/data.sql")" -gt 1000000 ] || { echo "data.sql too small"; exit 1; }
echo "dumped in $(( $(date +%s)-t0 )) s: $(du -sh "$OUT" | cut -f1) → $OUT"
echo "OK → $OUT"
