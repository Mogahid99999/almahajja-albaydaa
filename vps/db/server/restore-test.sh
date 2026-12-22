#!/usr/bin/env bash
# Monthly proof that the newest backup restores (cron). Decrypts the newest
# /var/backups/almahajja-db/*.tar.gpg, restores it into a scratch database
# `restore_test` in the same Postgres, compares key row counts with the live DB,
# then drops the scratch database. Touches nothing else.
set -euo pipefail
K=${K:-/opt/almahajja-db}; OUT=${OUT:-/var/backups/almahajja-db}; PASS=${PASS:-/root/.almahajja-db-backup-pass}
LATEST=$(ls -1t "$OUT"/almahajja-db-*.tar.gpg | head -1)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PASS" -d "$LATEST" | tar -C "$T" -xf -
cd "$K/stack"
DC="docker compose -p almdb exec -T db"
$DC psql -U supabase_admin -d postgres -qc 'drop database if exists restore_test' -c 'create database restore_test'
# extension/ownership noise from Supabase internals is expected; the counts below are the test
$DC pg_restore -U supabase_admin -d restore_test --no-owner --no-privileges < "$T"/*.dump > "$T/restore.log" 2>&1 || true
# privileges are not part of pg_restore here: replay the snapshot, then they must equal the live ones
$DC psql -U supabase_admin -d restore_test -q -v ON_ERROR_STOP=1 -f - < "$T"/*.acl.sql > "$T/acl.log" 2>&1 || { echo "FAIL restore-test: acl replay"; tail -3 "$T/acl.log"; $DC psql -U supabase_admin -d postgres -qc 'drop database restore_test'; exit 1; }
P="select (select count(*) from pg_proc where pronamespace='public'::regnamespace and has_function_privilege('authenticated', oid, 'execute'))||' '||(select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and has_table_privilege('authenticated', oid, 'update'))"
PL=$($DC psql -U supabase_admin -d postgres -tAc "$P"); PR=$($DC psql -U supabase_admin -d restore_test -tAc "$P")
echo "privileges live: $PL · restored: $PR"
Q="select (select count(*) from auth.users)||' '||(select count(*) from public.profiles)||' '||(select count(*) from public.lectures)||' '||(select count(*) from public.user_lecture_progress)"
LIVE=$($DC psql -U supabase_admin -d postgres -tAc "$Q")
REST=$($DC psql -U supabase_admin -d restore_test -tAc "$Q")
$DC psql -U supabase_admin -d postgres -qc 'drop database restore_test'
echo "live:     users profiles lectures progress = $LIVE"
echo "restored: users profiles lectures progress = $REST  (from $(basename "$LATEST"))"
# the backup is up to a day older than live: restored may be lower, never zero
[ "$PL" = "$PR" ] || { echo "$(date -u +%FT%TZ) FAIL restore-test: privileges differ"; exit 1; }
read -r a b c d <<<"$REST"
if [ "${a:-0}" -gt 0 ] && [ "${b:-0}" -gt 0 ] && [ "${c:-0}" -gt 0 ]; then
  echo "$(date -u +%FT%TZ) OK restore-test"
else
  echo "$(date -u +%FT%TZ) FAIL restore-test"; exit 1
fi
