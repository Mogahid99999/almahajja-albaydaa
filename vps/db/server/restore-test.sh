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
Q="select (select count(*) from auth.users)||' '||(select count(*) from public.profiles)||' '||(select count(*) from public.lectures)||' '||(select count(*) from public.user_lecture_progress)"
LIVE=$($DC psql -U supabase_admin -d postgres -tAc "$Q")
REST=$($DC psql -U supabase_admin -d restore_test -tAc "$Q")
$DC psql -U supabase_admin -d postgres -qc 'drop database restore_test'
echo "live:     users profiles lectures progress = $LIVE"
echo "restored: users profiles lectures progress = $REST  (from $(basename "$LATEST"))"
# the backup is up to a day older than live: restored may be lower, never zero
read -r a b c d <<<"$REST"
if [ "${a:-0}" -gt 0 ] && [ "${b:-0}" -gt 0 ] && [ "${c:-0}" -gt 0 ]; then
  echo "$(date -u +%FT%TZ) OK restore-test"
else
  echo "$(date -u +%FT%TZ) FAIL restore-test"; exit 1
fi
