#!/usr/bin/env bash
# The one script for moving the database off hosted Supabase onto our DB VPS.
# Run from Git Bash on the PC, from the repo root:
#   bash vps/db/migrate.sh key        install our SSH key on the DB VPS (password from .env, once)
#   bash vps/db/migrate.sh prepare    send the kit, set up the server, DNS + TLS for api.almahajja.app
#   bash vps/db/migrate.sh trial      fresh prod dump → load on the server (cron OFF) → tests. Prod is not changed.
#   bash vps/db/migrate.sh cutover    THE MOVE (~1 h, app read-only meanwhile)
#   bash vps/db/migrate.sh rollback   undo the cut-over (hosted writable again, OTA + services back)
#   bash vps/db/migrate.sh status     what runs where
#   bash vps/db/migrate.sh smoke      the API tests only (API=http://localhost:8000 for the local stack)
# Order: key → prepare → trial (as often as you like) → cutover.
# Needs in .env: VPS_DB_IP, VPS_DB_PASSWORD (key step only), SUPABASE_DB_PASSWORD, SUPABASE_ACCESS_TOKEN,
# SUPABASE_URL (hosted), CLOUDFLARE_domain_TOKEN, the keys make-env.mjs reads. Prints no secrets.
set -euo pipefail
case "${1:-}" in key|prepare|trial|cutover|rollback|status|smoke) ;; *) sed -n "2,12p" "$0"; exit 2 ;; esac
cd "$(dirname "$0")/../.."
ROOT=$(pwd); APP=$(dirname "$ROOT"); KIT=vps/db
API=${API:-https://api.almahajja.app}; SITE=https://almahajja.app; ZONE=4eb7d019a121a31978b5cf38476f0015
KEY=$HOME/.ssh/almahajja_db_ed25519; OLDKEY=$HOME/.ssh/lims_vps_ed25519
envget() { grep -E "^$1=" .env | head -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/'; }
# SHARED=1: the DB stack runs on the current live VPS (no second server). Same steps, other setup script,
# our existing SSH key, no password step. INGRESS=tunnel (default, Cloudflare tunnel) or caddy (80/443 free).
SHARED=${SHARED:-0}; INGRESS=${INGRESS:-tunnel}
if [ "$SHARED" = 1 ]; then IP=161.97.135.4; KEY=$OLDKEY; else IP=$(envget VPS_DB_IP); fi
[ -n "$IP" ] || [ "$1" = smoke ] || { echo "VPS_DB_IP missing in .env"; exit 1; }
REF=$(grep -hE '^(SUPABASE_URL|EXPO_PUBLIC_SUPABASE_URL)=' .env | grep -oE '[a-z0-9]{20}\.supabase\.co' | head -1 | cut -d. -f1)
[ ${#REF} = 20 ] || { echo "no hosted *.supabase.co URL in .env"; exit 1; }
HOSTED=https://$REF.supabase.co
ANON=$(envget EXPO_PUBLIC_SUPABASE_ANON_KEY)
SSH="ssh -i $KEY -o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new root@$IP"
OSSH="ssh -n -i $OLDKEY -o BatchMode=yes -o ConnectTimeout=20 root@161.97.135.4"
BK=$APP/db-backups; mkdir -p "$BK"; LOG=$BK/migrate-$(date +%F).log
say() { echo; echo "=== $(date +%T) $*" | tee -a "$LOG"; }
hsql() { node $KIT/hosted-sql.mjs "$1"; }
if [ -n "${ANSWERS:-}" ]; then exec 4<"$ANSWERS"; else exec 4<&0; fi
confirm() { read -r -u 4 -p "$1 — type YES to go on: " a; [ "$a" = YES ] || { echo "stopped"; exit 1; }; }
code() { curl -s -o /dev/null -w '%{http_code}' --max-time 30 "$@"; }
check() { local want=$1 got; shift; got=$(code "$@"); printf '   %-44s %s\n' "$LABEL" "$got"; [ "$got" = "$want" ] || { echo "   expected $want"; return 1; }; }

dns() {
  local T id body; T=$(envget CLOUDFLARE_domain_TOKEN)
  id=$(curl -s -H "Authorization: Bearer $T" "https://api.cloudflare.com/client/v4/zones/$ZONE/dns_records?name=api.almahajja.app" | node -pe 'JSON.parse(require("fs").readFileSync(0)).result?.[0]?.id ?? ""')
  body="{\"type\":\"A\",\"name\":\"api.almahajja.app\",\"content\":\"$IP\",\"proxied\":false,\"ttl\":60,\"comment\":\"self-hosted Supabase (vps/db)\"}"
  if [ -n "$id" ]; then curl -s -X PUT -H "Authorization: Bearer $T" -H 'Content-Type: application/json' "https://api.cloudflare.com/client/v4/zones/$ZONE/dns_records/$id" -d "$body"
  else curl -s -X POST -H "Authorization: Bearer $T" -H 'Content-Type: application/json' "https://api.cloudflare.com/client/v4/zones/$ZONE/dns_records" -d "$body"; fi \
    | node -pe 'const j=JSON.parse(require("fs").readFileSync(0)); j.success ? "   DNS api.almahajja.app → "+j.result.content+" (DNS only, ttl 60)" : "   DNS FAILED "+JSON.stringify(j.errors)'
}

# SHARED=1: the dump runs ON the server (fast link to Supabase); prints the server path of the dump
remote_dump() {
  local n; n=$(date +%F-%H%M)-full
  scp -i "$KEY" -q $KIT/server/dump-remote.sh root@$IP:/opt/almahajja-db/server/dump-remote.sh
  printf '%s\n%s\n' "$REF" "$(envget SUPABASE_DB_PASSWORD)" | $SSH "bash /opt/almahajja-db/server/dump-remote.sh $n" | tee -a "$LOG" | tail -1 | sed 's/^OK → //'
}

send_dump() { # <local dump dir> → prints the server path
  local d=$1 n; n=$(basename "$d")
  $SSH "mkdir -p /opt/almahajja-db/dumps/$n && chmod 700 /opt/almahajja-db/dumps"
  tar -C "$d" -cf - $(cd "$d" && ls roles.sql schema.sql data.sql cron_jobs.sql counts.txt active_jobs.txt 2>/dev/null) | gzip -1 | $SSH "gunzip | tar -C /opt/almahajja-db/dumps/$n -xf -"
  echo "/opt/almahajja-db/dumps/$n"
}

smoke() { # [hosted] — also check a token issued by hosted (only while hosted is writable)
  say "tests through $API"
  LABEL="anon key: REST sections"; check 200 "$API/rest/v1/sections?select=id&limit=1" -H "apikey: $ANON"
  LABEL="publishable key: REST sections"; check 200 "$API/rest/v1/sections?select=id&limit=1" -H "apikey: $(envget EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY)"
  LABEL="secret key: auth admin"; check 200 "$API/auth/v1/admin/users?per_page=1" -H "apikey: $(envget SUPABASE_SECRET_KEY)"
  LABEL="forged key refused"; check 401 "$API/rest/v1/sections?select=id&limit=1" -H "apikey: ${ANON%?????}AAAAA"
  case $API in http://localhost*) ;; *) LABEL="/pg (meta) not public"; check 404 "$API/pg/tables";; esac
  local r tok rt uid
  r=$(curl -s --max-time 30 "$API/auth/v1/signup" -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{}')
  tok=$(echo "$r" | node -pe 'JSON.parse(require("fs").readFileSync(0)).access_token ?? ""'); rt=$(echo "$r" | node -pe 'JSON.parse(require("fs").readFileSync(0)).refresh_token ?? ""'); uid=$(echo "$r" | node -pe 'JSON.parse(require("fs").readFileSync(0)).user?.id ?? ""')
  [ -n "$tok" ] || { echo "   guest sign-up FAILED: ${r:0:200}"; return 1; }
  echo "   guest sign-up                                200"
  LABEL="guest: auth user"; check 200 "$API/auth/v1/user" -H "apikey: $ANON" -H "Authorization: Bearer $tok"
  LABEL="guest: rpc app_open"; check 200 -X POST "$API/rest/v1/rpc/app_open" -H "apikey: $ANON" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' -d '{}'
  LABEL="guest: refresh token"; check 200 "$API/auth/v1/token?grant_type=refresh_token" -H "apikey: $ANON" -H 'Content-Type: application/json' -d "{\"refresh_token\":\"$rt\"}"
  LABEL="functions: r2-read-url reaches code"; check 400 "$API/functions/v1/r2-read-url" -H "apikey: $ANON" -H "Authorization: Bearer $tok" -H 'Content-Type: application/json' -d '{}'
  LABEL="functions: no token refused"; check 401 "$API/functions/v1/r2-read-url" -H 'Content-Type: application/json' -d '{}'
  if [ "${1:-}" = hosted ]; then
    local h; h=$(curl -s "$HOSTED/auth/v1/signup" -H "apikey: $ANON" -H 'Content-Type: application/json' -d '{}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).access_token ?? ""')
    LABEL="hosted ES256 token: REST"; check 200 "$API/rest/v1/sections?select=id&limit=1" -H "apikey: $ANON" -H "Authorization: Bearer $h"
  fi
  # the test guest is not kept
  LABEL="test guest removed"; check 200 -X DELETE "$API/auth/v1/admin/users/$uid" -H "apikey: $(envget SUPABASE_SECRET_KEY)"
}

# files on the current VPS that name the hosted URL (prd only; staging stays on Supabase)
OLD_ENVS="/opt/almahajja-certs/.env.prd:/opt/almahajja-certs:almahajja-certs
/opt/almahajja-live/secrets/worker-prd.env:/opt/almahajja-live:almahajja-media-worker
/opt/almahajja-pair/secrets/coordinator-prd.env:/opt/almahajja-pair:almahajja-pair-coordinator"

case "${1:-}" in
key)
  if [ "$SHARED" = 1 ]; then $SSH 'echo "shared server: key login OK, $(nproc) cores, $(free -h | awk "/Mem/{print \$2}") RAM"'; exit 0; fi
  [ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N '' -C almahajja-db -f "$KEY"
  if $SSH true 2>/dev/null; then echo "key login already works"
  else
    PW=$(envget VPS_DB_PASSWORD); : "${PW:?VPS_DB_PASSWORD missing in .env}"
    HK=$(ssh-keyscan -t ed25519 "$IP" 2>/dev/null | ssh-keygen -lf - | awk '{print $2}')
    PUB=$(cat "$KEY.pub")
    plink -batch -hostkey "$HK" -pw "$PW" "root@$IP" "mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && (grep -qF '$PUB' ~/.ssh/authorized_keys || echo '$PUB' >> ~/.ssh/authorized_keys)" \
      || { echo; echo "Password login was refused. Add this public key in the Contabo panel (or to /root/.ssh/authorized_keys), then run key again:"; cat "$KEY.pub"; exit 1; }
  fi
  $SSH '. /etc/os-release; echo "key login OK · $PRETTY_NAME · $(nproc) cores · $(free -h | awk "/Mem/{print \$2}") RAM · disk $(df -h / | awk "NR==2{print \$4}") free"; docker --version 2>/dev/null || echo "docker: not yet"'
  ;;

prepare)
  $SSH true || { echo "run key first"; exit 1; }
  say "config for $API"
  node $KIT/make-env.mjs "$API" "$SITE"
  say "send the kit to /opt/almahajja-db"
  B=$(mktemp -d); mkdir -p "$B/k"
  cp $KIT/restore.sh $KIT/filter-data.mjs $KIT/post-restore.sql $KIT/verify-counts.mjs "$B/k/"; cp -r $KIT/server "$B/k/"
  tar -C $KIT --exclude=stack/volumes/db/data -cf - stack | tar -C "$B/k" -xf -
  for f in supabase/functions/*/; do n=$(basename "$f"); case $n in main|hello) ;; *) cp -r "$f" "$B/k/stack/volumes/functions/";; esac; done
  $SSH 'mkdir -p /opt/almahajja-db/stack/volumes/functions && cd /opt/almahajja-db/stack/volumes/functions && find . -mindepth 1 -maxdepth 1 ! -name main ! -name hello ! -name deno.jsonc -exec rm -rf {} +'
  tar -C "$B/k" -czf - . | $SSH 'tar -C /opt/almahajja-db -xzf - && chmod 600 /opt/almahajja-db/stack/.env /opt/almahajja-db/stack/functions.env && chmod 700 /opt/almahajja-db/server/*.sh'
  rm -rf "$B"
  # the local stack goes back to its localhost config
  node $KIT/make-env.mjs http://localhost:8000 > /dev/null
  if [ "$SHARED" = 1 ]; then
    say "server setup on the LIVE VPS (limits, swap, backups, stack; no upgrades, no firewall/Docker changes), ingress=$INGRESS"
    $SSH "INGRESS=$INGRESS bash /opt/almahajja-db/server/setup-shared.sh" 2>&1 | tee -a "$LOG"
  else
    say "server setup (packages, firewall, Docker, Caddy, backups, stack)"
    $SSH 'bash /opt/almahajja-db/server/setup.sh' 2>&1 | tee -a "$LOG"
  fi
  if [ "$SHARED" = 1 ] && [ "$INGRESS" = tunnel ]; then
    say "DNS: nothing to do here, the Cloudflare tunnel public hostname creates the record"
    echo "   Cloudflare Zero Trust > Tunnels > almahajja-tunnel > Public hostnames > add api.almahajja.app > HTTP > almdb-front:8080"
    echo "   (if a plain api.almahajja.app DNS record already exists, delete it first)"
    for i in 1 2 3; do [ "$(code "$API/auth/v1/health" -H "apikey: $ANON")" = 200 ] && break; sleep 5; done
  else
    say "DNS"; dns
    say "TLS certificate + health (can take a minute after DNS)"
    for i in $(seq 1 30); do [ "$(code "$API/auth/v1/health" -H "apikey: $ANON")" = 200 ] && break; sleep 10; done
  fi
  LABEL="https $API/auth/v1/health"; check 200 "$API/auth/v1/health" -H "apikey: $ANON"
  $SSH cat /root/.almahajja-db-backup-pass > "$BK/backup-passphrase.txt"; chmod 600 "$BK/backup-passphrase.txt"
  echo "   backup passphrase copied to $BK/backup-passphrase.txt — keep it safe (backups cannot be opened without it)"
  echo "prepare OK — next: bash vps/db/migrate.sh trial"
  ;;

trial)
  $SSH true || { echo "run key + prepare first"; exit 1; }
  say "fresh dump of prod (read-only on prod)"
  if [ "$SHARED" = 1 ]; then S=$(remote_dump); case $S in /opt/*) ;; *) echo "dump failed"; exit 1;; esac
  else OUT=$(bash $KIT/dump.sh 2>&1 | tee -a "$LOG" | tail -1 | sed 's/^OK → //'); D=$(cd "$OUT" && pwd); fi
  say "load on the server (cron jobs stay OFF)"
  [ "$SHARED" = 1 ] || S=$(send_dump "$D")
  $SSH "bash /opt/almahajja-db/server/load.sh $S" 2>&1 | grep -E '^(==|cron|[0-9]+ tables|MISMATCH|load OK)' | tee -a "$LOG"
  smoke hosted
  say "backup once (local + R2)"
  $SSH 'bash /opt/almahajja-db/server/backup.sh' | tee -a "$LOG"
  say "cut-over OTA updates ready?"
  [ -f "$BK/cutover-ota.json" ] && node -e 'const s=require(process.argv[1]);for(const[k,v] of Object.entries(s)) console.log("   "+k+": prepared "+(v.prepared?"yes":"no")+", uploaded "+(v.ids?"yes":"no"))' "$BK/cutover-ota.json" || echo "   not yet: node vps/db/cutover-ota.mjs prep"
  echo "trial OK — the server holds a copy of today's data; prod was not changed"
  ;;

cutover)
  say "pre-flight"
  $SSH true; LABEL="new API health"; check 200 "$API/auth/v1/health" -H "apikey: $ANON"
  [ -f "$BK/cutover-ota.json" ] || { echo "run: node vps/db/cutover-ota.mjs prep"; exit 1; }
  node -e 'const s=require(process.argv[1]); process.exit(["1.1.8","1.1.9","1.1.10"].every(r=>s[r]?.ids)?0:1)' "$BK/cutover-ota.json" \
    || { say "upload the cut-over OTA updates (not live yet)"; node $KIT/cutover-ota.mjs publish | tee -a "$LOG"; }
  $OSSH true
  echo; echo "This freezes the app on hosted Supabase (read-only), copies everything to $IP, and switches"
  echo "the app (OTA), the admin web, go.almahajja.app and the services on 161.97.135.4 to $API."
  confirm "No live broadcast or pair session is running now"
  # RESUME_C=<cut-over dir> RESUME_DUMP=<dump dir on the server>: continue after a stop that came once the freeze and the dump were done
  C=${RESUME_C:-$BK/cutover-$(date +%Y%m%d-%H%M)}; mkdir -p "$C"; echo "$C" > "$BK/cutover-last.txt"
  trap 'echo; echo "!!! cut-over STOPPED (see $LOG). Fix and re-run the failed step by hand, or: bash vps/db/migrate.sh rollback"' ERR

  if [ -n "${RESUME_DUMP:-}" ]; then
    say "1-2/8 already done (freeze + dump $RESUME_DUMP), continuing"
    S=$RESUME_DUMP; $SSH "cat > $S/active_jobs.txt" < "$C/active_jobs.txt"; echo "$S" > "$C/dump.txt"
  else
  say "1/8 freeze hosted"
  hsql "select jobname from cron.job where active order by jobname" | node -pe 'JSON.parse(require("fs").readFileSync(0)).map(r=>r.jobname).join("\n")' > "$C/active_jobs.txt"
  hsql "select value from public.app_config where key='min_app_version'" | node -pe 'JSON.parse(require("fs").readFileSync(0))[0]?.value ?? ""' > "$C/min_app_version.txt"
  echo "   active cron jobs saved: $(wc -l < "$C/active_jobs.txt") · min_app_version was $(cat "$C/min_app_version.txt")"
  # builds without the OTA (older than 1.1.8) are told to update from the store
  hsql "update public.app_config set value='1.1.8' where key='min_app_version'" > /dev/null
  hsql "select cron.alter_job(jobid, active := false) from cron.job where active" > /dev/null
  hsql "alter database postgres set default_transaction_read_only = on" > /dev/null
  hsql "select count(pg_terminate_backend(pid)) from pg_stat_activity where datname='postgres' and pid <> pg_backend_pid() and backend_type='client backend' and not (select rolsuper from pg_roles where rolname=usename)" > /dev/null
  sleep 5
  RO=$(hsql "select current_setting('default_transaction_read_only') ro" | node -pe 'JSON.parse(require("fs").readFileSync(0))[0].ro')
  echo "   hosted read-only: $RO"; [ "$RO" = on ] || { echo "freeze failed — nothing else was changed; run rollback"; exit 1; }

  say "2/8 final dump"
  if [ "$SHARED" = 1 ]; then
    S=$(remote_dump); case $S in /opt/*) ;; *) echo "dump failed"; exit 1;; esac
    $SSH "cat > $S/active_jobs.txt" < "$C/active_jobs.txt"; echo "$S" > "$C/dump.txt"
  else
    OUT=$(bash $KIT/dump.sh 2>&1 | tee -a "$LOG" | tail -1 | sed 's/^OK → //'); D=$(cd "$OUT" && pwd)
    cp "$C/active_jobs.txt" "$D/"; echo "$D" > "$C/dump.txt"
  fi
  fi

  say "3/8 load on the server, cron jobs ON"
  [ "$SHARED" = 1 ] || S=$(send_dump "$D")
  [ -n "${SKIP_LOAD:-}" ] || $SSH "bash /opt/almahajja-db/server/load.sh $S --activate-cron" 2>&1 | grep -E '^(==|cron|[0-9]+ tables|MISMATCH|load OK)' | tee -a "$LOG"

  say "4/8 tests"
  smoke

  say "5/8 app: cut-over OTA live (1.1.8, 1.1.9, 1.1.10 · android + ios)"
  node $KIT/cutover-ota.mjs activate | tee -a "$LOG"

  say "6/8 services on 161.97.135.4 (prd only)"
  TS=$(date +%Y%m%d-%H%M)
  echo "$OLD_ENVS" | while IFS=: read -r f dir svc; do
    $OSSH "cp -p $f $f.bak-cutover-$TS && sed -i 's#$HOSTED#$API#g' $f && cd $dir && docker compose up -d --no-deps --force-recreate $svc >/dev/null 2>&1 && echo '   $svc: switched ('\$(grep -c '$API' $f)' lines)'"
  done
  $OSSH "cd /opt/almahajja-go && cp -p public/config.js public/config.js.bak-cutover-$TS && cp -p nginx.conf nginx.conf.bak-cutover-$TS && sed -i 's#$HOSTED#$API#g' public/config.js && sed -i 's#connect-src https://\*\.supabase\.co;#connect-src $API https://*.supabase.co;#' nginx.conf && docker compose up -d --force-recreate almahajja-go >/dev/null 2>&1 && echo '   almahajja-go: switched'"
  echo "$TS" > "$C/old-vps-ts.txt"

  say "7/8 admin web (same build, URL re-pointed)"
  scp -i "$OLDKEY" -q $KIT/admin-web-repoint.mjs root@161.97.135.4:/tmp/admin-web-repoint.mjs
  $OSSH "cd /opt/almahajja-admin && rm -rf site.new && cp -a site site.new && cp -a site site.bak-cutover-$TS && docker run --rm -v /opt/almahajja-admin/site.new:/s -v /tmp/admin-web-repoint.mjs:/r.mjs:ro node:22-alpine node /r.mjs /s '$HOSTED' '$API' && cp -a site.new/. site/ && rm -rf site.new && echo '   admin web: switched (admins sign in once more)'"

  say "8/8 local .env"
  echo "   EXPO_PUBLIC_SUPABASE_URL in .env → $API (SUPABASE_URL keeps the hosted URL for dump.sh/hosted-sql)"
  read -r -u 4 -p "   change that one line now? [y/N] " a
  if [ "$a" = y ]; then cp -p .env "$C/env.before"; sed -i "s#^EXPO_PUBLIC_SUPABASE_URL=.*#EXPO_PUBLIC_SUPABASE_URL=$API#" .env; echo "   done (copy before: $C/env.before)"; fi
  echo
  echo "CUT-OVER DONE. Still by hand:"
  echo "  - EAS → production env: EXPO_PUBLIC_SUPABASE_URL = $API (for the next store build)"
  echo "  - staging stays on hosted Supabase; hosted prod stays read-only (old builds see «update»)"
  echo "  - watch: bash vps/db/migrate.sh status"
  ;;

rollback)
  C=$(cat "$BK/cutover-last.txt"); echo "undo cut-over $C"
  echo "Anything written on the new server since the cut-over is NOT copied back."
  confirm "Put the app back on hosted Supabase"
  say "hosted writable + cron + min version"
  hsql "set default_transaction_read_only = off; alter database postgres reset default_transaction_read_only;" > /dev/null
  while read -r j; do [ -n "$j" ] && hsql "set default_transaction_read_only = off; select cron.alter_job(jobid, active := true) from cron.job where jobname = '$j'" > /dev/null; done < "$C/active_jobs.txt"
  [ -s "$C/min_app_version.txt" ] && hsql "set default_transaction_read_only = off; update public.app_config set value='$(cat "$C/min_app_version.txt")' where key='min_app_version'" > /dev/null
  hsql "select current_setting('default_transaction_read_only') ro, (select count(*) from cron.job where active) active_jobs"
  say "new server: cron OFF"
  $SSH "cd /opt/almahajja-db/stack && docker compose -p almdb exec -T db psql -U supabase_admin -d postgres -qc 'update cron.job set active=false'"
  say "OTA back"; node $KIT/cutover-ota.mjs rollback | tee -a "$LOG"
  if [ -f "$C/old-vps-ts.txt" ]; then
    TS=$(cat "$C/old-vps-ts.txt"); say "services on 161.97.135.4 back"
    echo "$OLD_ENVS" | while IFS=: read -r f dir svc; do
      $OSSH "[ -f $f.bak-cutover-$TS ] && cp -p $f.bak-cutover-$TS $f && cd $dir && docker compose up -d --no-deps --force-recreate $svc >/dev/null 2>&1 && echo '   $svc: back'"
    done
    $OSSH "cd /opt/almahajja-go && cp -p public/config.js.bak-cutover-$TS public/config.js && cp -p nginx.conf.bak-cutover-$TS nginx.conf && docker compose up -d --force-recreate almahajja-go >/dev/null 2>&1 && echo '   almahajja-go: back'"
    $OSSH "cd /opt/almahajja-admin && [ -d site.bak-cutover-$TS ] && cp -a site.bak-cutover-$TS/index.html site/index.html && echo '   admin web: back'"
  fi
  [ -f "$C/env.before" ] && { cp -p "$C/env.before" .env; echo "   .env restored"; }
  echo "rollback done"
  ;;

smoke) smoke ;;

status)
  echo "new server $IP:"; $SSH 'cd /opt/almahajja-db/stack && docker compose -p almdb ps --format "  {{.Name}}: {{.Status}}"; tail -2 /var/log/almahajja-db-backup.log 2>/dev/null | sed "s/^/  /"' || true
  LABEL="$API health"; check 200 "$API/auth/v1/health" -H "apikey: $ANON" || true
  echo "hosted:"; hsql "select current_setting('default_transaction_read_only') read_only, (select count(*) from cron.job where active) active_cron_jobs" || true
  ;;

*) sed -n '2,12p' "$0"; exit 2 ;;
esac
