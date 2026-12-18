#!/usr/bin/env bash
# Nightly backup of the self-hosted DB (cron: /etc/cron.d/almahajja-db).
#   - roles + full database, pg_dump custom format (compressed), encrypted with
#     /root/.almahajja-db-backup-pass (AES256, gpg symmetric);
#   - kept 14 days in /var/backups/almahajja-db;
#   - copied off the server to R2 (bucket from stack/functions.env, prefix db-backups/), kept 30 days there.
# Exit code ≠ 0 on any failure; the last line of /var/log/almahajja-db-backup.log says OK or FAIL.
set -euo pipefail
K=${K:-/opt/almahajja-db}; OUT=${OUT:-/var/backups/almahajja-db}; PASS=${PASS:-/root/.almahajja-db-backup-pass}
TS=$(date -u +%Y%m%d-%H%M); F="$OUT/almahajja-db-$TS"
trap 'echo "$(date -u +%FT%TZ) FAIL backup $TS"' ERR
cd "$K/stack"
DC="docker compose -p almdb exec -T db"
$DC pg_dumpall -U supabase_admin --roles-only > "$F.roles.sql"
$DC pg_dump -U supabase_admin -d postgres -Fc -Z 6 > "$F.dump"
# what each role may do (a restore alone leaves the default, wider privileges: replay this after it)
$DC psql -U supabase_admin -d postgres -At -f - < "$K/server/acl-export.sql" > "$F.acl.sql"
[ -s "$F.acl.sql" ]
# a dump that pg_restore cannot list is not a backup
$DC pg_restore --list < "$F.dump" > /dev/null
tar -C "$OUT" -cf - "$(basename "$F").roles.sql" "$(basename "$F").dump" "$(basename "$F").acl.sql" \
  | gpg --batch --yes --pinentry-mode loopback --passphrase-file "$PASS" --symmetric --cipher-algo AES256 -o "$F.tar.gpg"
rm -f "$F.roles.sql" "$F.dump" "$F.acl.sql"
find "$OUT" -name 'almahajja-db-*.tar.gpg' -mtime +14 -delete

# off-box copy (R2, S3 API); OFFBOX=0 only for a local test
[ "${OFFBOX:-1}" = 0 ] && { echo "$(date -u +%FT%TZ) OK backup $TS (local only)"; exit 0; }
set -a; . <(grep -E '^R2_(ACCESS_KEY_ID|SECRET_ACCESS_KEY|ENDPOINT|BUCKET)=' "$K/stack/functions.env"); set +a
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare \
  RCLONE_CONFIG_R2_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  RCLONE_CONFIG_R2_ENDPOINT="$R2_ENDPOINT" RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
rclone copyto -q "$F.tar.gpg" "r2:$R2_BUCKET/db-backups/$(basename "$F").tar.gpg"
rclone delete -q --min-age 30d "r2:$R2_BUCKET/db-backups/"
echo "$(date -u +%FT%TZ) OK backup $TS $(du -h "$F.tar.gpg" | cut -f1)"
