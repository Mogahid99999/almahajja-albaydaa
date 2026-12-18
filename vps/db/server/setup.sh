#!/usr/bin/env bash
# One-time (and re-runnable) preparation of the DB VPS. Run ON the server as root:
#   bash /opt/almahajja-db/server/setup.sh
# Ubuntu 22.04/24.04. Safe to run again: every step checks before it changes.
# What it does: updates, firewall (22/80/443 only), fail2ban, swap, Docker, Caddy (TLS for
# api.almahajja.app → 127.0.0.1:8000), key-only SSH (only when a key is installed),
# nightly encrypted backups + a monthly restore test (cron), then starts the stack.
set -euo pipefail
K=/opt/almahajja-db
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
[ -f "$K/stack/.env" ] || { echo "missing $K/stack/.env (run migrate.sh prepare from the PC)"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "== packages"
apt-get update -qq
apt-get -y -qq upgrade
apt-get -y -qq install ca-certificates curl gnupg ufw fail2ban unattended-upgrades rclone nodejs jq >/dev/null
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null 2>&1 || true

echo "== swap"
if ! swapon --show | grep -q .; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -q -w vm.swappiness=10; echo 'vm.swappiness=10' > /etc/sysctl.d/90-almahajja.conf
fi

echo "== firewall"
ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
for p in 22/tcp 80/tcp 443/tcp; do ufw allow $p >/dev/null; done
ufw --force enable >/dev/null
systemctl enable --now fail2ban >/dev/null

echo "== ssh: key only (when a key is installed)"
if [ -s /root/.ssh/authorized_keys ]; then
  cat > /etc/ssh/sshd_config.d/90-almahajja.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
  sshd -t && systemctl reload ssh 2>/dev/null || systemctl reload sshd
else
  echo "   no /root/.ssh/authorized_keys — password login left ON"
fi

echo "== docker"
if ! command -v docker >/dev/null; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -qq && apt-get -y -qq install docker-ce docker-ce-cli containerd.io docker-compose-plugin >/dev/null
fi
cat > /etc/docker/daemon.json <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
EOF
systemctl restart docker

echo "== caddy"
if ! command -v caddy >/dev/null; then
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq && apt-get -y -qq install caddy >/dev/null
fi
install -m 0644 "$K/server/Caddyfile" /etc/caddy/Caddyfile
systemctl enable caddy >/dev/null; systemctl reload caddy 2>/dev/null || systemctl restart caddy

echo "== backups"
install -d -m 700 /var/backups/almahajja-db
[ -s /root/.almahajja-db-backup-pass ] || { head -c 32 /dev/urandom | base64 > /root/.almahajja-db-backup-pass; chmod 600 /root/.almahajja-db-backup-pass; echo "   NEW backup passphrase created: /root/.almahajja-db-backup-pass — copy it off the server (migrate.sh prepare does)"; }
chmod 700 "$K/server/"*.sh
install -m 0644 "$K/server/almahajja-db.cron" /etc/cron.d/almahajja-db

echo "== stack"
cd "$K/stack"
# shellcheck disable=SC1091
. "$K/server/services.sh"
docker compose -p almdb pull -q $SERVICES
docker compose -p almdb up -d $SERVICES
for i in $(seq 1 60); do
  bad=$(docker compose -p almdb ps --format '{{.Name}} {{.Health}}' | grep -vE ' (healthy|)$' || true)
  [ -z "$bad" ] && break; sleep 5
done
docker compose -p almdb ps --format '{{.Name}}: {{.Status}}'
echo "setup OK"
