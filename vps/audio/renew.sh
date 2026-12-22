#!/bin/sh
# Renews audio.almahajja.app (Let's Encrypt, Cloudflare DNS, key in cloudflare.ini, root-only) and reloads nginx.
# Run daily by /etc/cron.d/almahajja-audio-cert; certbot only renews within 30 days of expiry.
cd /opt/almahajja-audio || exit 1
docker run --rm --name almahajja-audio-certbot -v "$PWD/letsencrypt:/etc/letsencrypt" -v "$PWD/cloudflare.ini:/cf.ini:ro" \
  certbot/dns-cloudflare renew --non-interactive --dns-cloudflare-credentials /cf.ini --dns-cloudflare-propagation-seconds 30 "$@" \
  && docker exec almahajja-audio nginx -s reload
