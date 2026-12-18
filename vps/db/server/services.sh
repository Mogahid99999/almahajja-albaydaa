# The compose services we run (sourced). Dropped on purpose: storage (files are on R2),
# imgproxy, realtime (the app does not use it), analytics/vector (logs), supavisor (no
# pooler: the app talks to PostgREST; nothing outside the host reaches Postgres).
# studio is left out too; start it on demand behind an SSH tunnel if ever needed.
SERVICES="db auth rest api-gw functions meta mail-templates"
