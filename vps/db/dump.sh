#!/usr/bin/env bash
# Full logical backup of the hosted Supabase prod DB (Supabase's documented
# path for moving to self-hosted: roles + schema + data, three files).
# Needs: Docker running (the Supabase CLI runs pg_dump in a container), and
# .env.backup.local at the repo root with ONE line:
#   SUPABASE_DB_URL=postgresql://postgres.<ref>:<password>@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres
# (session pooler, port 5432; the password is from Dashboard → Database).
# Output: ../db-backups/<date>-full/ (outside the repo). Nothing here writes to prod.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f .env.backup.local ] && { set -a; . ./.env.backup.local; set +a; } || { set -a; eval "$(grep -E "^SUPABASE_(DB_PASSWORD|DB_URL)=" .env)"; set +a; }
if [ -z "${SUPABASE_DB_URL:-}" ] && [ -n "${SUPABASE_DB_PASSWORD:-}" ]; then
  REF=$(grep -hE '^(SUPABASE_URL|EXPO_PUBLIC_SUPABASE_URL)=' .env | grep -oE '[a-z0-9]{20}\.supabase\.co' | head -1 | cut -d. -f1)  # hosted ref (SUPABASE_URL survives the cut-over)
  PW=$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$SUPABASE_DB_PASSWORD")
  SUPABASE_DB_URL="postgresql://postgres.$REF:$PW@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres"
fi
: "${SUPABASE_DB_URL:?set SUPABASE_DB_PASSWORD (or SUPABASE_DB_URL) in .env.backup.local}"
OUT="../db-backups/$(date +%F-%H%M)-full"; mkdir -p "$OUT"
npx -y supabase@latest db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/roles.sql" --role-only
npx -y supabase@latest db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/schema.sql"
npx -y supabase@latest db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/data.sql" --use-copy --data-only
# cron.job is not in any dump: export the job definitions as cron.schedule calls
psql "$SUPABASE_DB_URL" -At -c "select format('select cron.schedule(%L, %L, %L);', jobname, schedule, command) || case when active then '' else format(E'\nupdate cron.job set active=false where jobname=%L;', jobname) end from cron.job order by jobid" > "$OUT/cron_jobs.sql"
# row counts to verify the restore against
psql "$SUPABASE_DB_URL" -At -c "select 'auth.users',count(*) from auth.users union all select 'auth.refresh_tokens',count(*) from auth.refresh_tokens union all select relname, n_live_tup from pg_stat_user_tables where schemaname='public' order by 1" > "$OUT/counts.txt"
ls -la "$OUT"; echo "OK → $OUT"
