#!/usr/bin/env bash
# Preparation of the DB stack ON THE LIVE VPS (shared with the broadcast/OTA/pair services).
# Run ON the server as root:   INGRESS=tunnel bash /opt/almahajja-db/server/setup-shared.sh
#   INGRESS=tunnel (default)  api.almahajja.app comes through the existing Cloudflare tunnel
#                             (owner adds ONE public hostname in the dashboard; no port 80/443 needed)
#   INGRESS=caddy             Caddy on 80/443 — only possible once the LIMS proxy no longer owns them
# Unlike setup.sh this NEVER: upgrades packages, touches the firewall/SSH/fail2ban, restarts Docker,
# or recreates any container that is not part of the `almdb` project. Every step checks first.
set -euo pipefail
K=/opt/almahajja-db; INGRESS=${INGRESS:-tunnel}
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ -f "$K/stack/.env" ] || { echo "missing $K/stack/.env (run migrate.sh prepare from the PC)"; exit 1; }
case $INGRESS in tunnel|caddy) ;; *) echo "INGRESS must be tunnel or caddy"; exit 1;; esac

echo "== checks"
command -v docker >/dev/null || { echo "docker missing"; exit 1; }
docker compose version >/dev/null || { echo "docker compose plugin missing"; exit 1; }
avail=$(free -m | awk '/^Mem:/{print $7}'); disk=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
echo "   memory available ${avail} MB · disk free ${disk} GB · load $(cut -d' ' -f1 /proc/loadavg)"
[ "$avail" -ge 2500 ] || [ "${FORCE:-0}" = 1 ] || { echo "less than 2500 MB available — stop (FORCE=1 to override)"; exit 1; }
[ "$disk" -ge 10 ] || { echo "less than 10 GB free"; exit 1; }
if ss -ltn | grep -qE '127\.0\.0\.1:8000 |0\.0\.0\.0:8000 '; then
  docker ps --format '{{.Names}}' | grep -qx supabase-envoy || { echo "port 8000 is used by something else"; exit 1; }
fi
docker network inspect almahajja_net >/dev/null 2>&1 || { echo "network almahajja_net not found (needed by the tunnel front)"; exit 1; }

echo "== missing tools only (no upgrade)"
need=""; for p in gpg:gnupg rclone:rclone jq:jq; do command -v "${p%%:*}" >/dev/null || need="$need ${p##*:}"; done
if [ -n "$need" ]; then DEBIAN_FRONTEND=noninteractive apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get -y -qq install --no-upgrade $need >/dev/null; fi
echo "   ok"

echo "== swap (the server had none)"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -q -w vm.swappiness=10; echo 'vm.swappiness=10' > /etc/sysctl.d/90-almahajja.conf
fi
swapon --show --noheadings | sed 's/^/   /'

echo "== backups"
install -d -m 700 /var/backups/almahajja-db
[ -s /root/.almahajja-db-backup-pass ] || { head -c 32 /dev/urandom | base64 > /root/.almahajja-db-backup-pass; chmod 600 /root/.almahajja-db-backup-pass; echo "   NEW backup passphrase: /root/.almahajja-db-backup-pass (migrate.sh prepare copies it to the PC)"; }
chmod 700 "$K/server/"*.sh
install -m 0644 "$K/server/almahajja-db.cron" /etc/cron.d/almahajja-db

echo "== stack (limits + log rotation)"
cd "$K/stack"
install -m 0644 "$K/server/docker-compose.shared.yml" docker-compose.shared.yml
install -m 0644 "$K/server/front.conf" front.conf
if grep -q '^COMPOSE_FILE=' .env; then sed -i 's#^COMPOSE_FILE=.*#COMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml#' .env; else printf '\nCOMPOSE_FILE=docker-compose.yml:docker-compose.shared.yml\n' >> .env; fi
# shellcheck disable=SC1091
. "$K/server/services.sh"
docker compose -p almdb config -q
docker compose -p almdb pull -q $SERVICES front
docker compose -p almdb up -d $SERVICES front
for i in $(seq 1 60); do
  bad=$(docker compose -p almdb ps --format '{{.Name}} {{.Health}}' | grep -vE ' (healthy|)$' || true)
  [ -z "$bad" ] && break; sleep 5
done
docker compose -p almdb ps --format '   {{.Name}}: {{.Status}}'

echo "== ingress: $INGRESS"
if [ "$INGRESS" = caddy ]; then
  if ss -ltn | grep -qE ':(80|443) '; then echo "ports 80/443 are in use (the LIMS proxy) — use INGRESS=tunnel, or move LIMS first"; exit 1; fi
  if ! command -v caddy >/dev/null; then
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq && apt-get -y -qq install caddy >/dev/null
  fi
  install -m 0644 "$K/server/Caddyfile" /etc/caddy/Caddyfile
  ufw status | grep -q inactive || { ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; }
  systemctl enable caddy >/dev/null; systemctl reload caddy 2>/dev/null || systemctl restart caddy
else
  code=$(docker exec almdb-front wget -qO- --server-response http://127.0.0.1:8080/auth/v1/health --header="apikey: x" 2>&1 | awk '/HTTP\//{print $2}' | tail -1 || true)
  echo "   front answers locally (health without a key → ${code:-?}; 401 is the expected answer)"
  echo "   NEXT (owner, Cloudflare dashboard): Zero Trust → Networks → Tunnels → almahajja-tunnel →"
  echo "   Public hostnames → add  api.almahajja.app  →  HTTP  almdb-front:8080"
fi
echo "setup-shared OK"
