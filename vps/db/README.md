# Self-hosted database: moving off hosted Supabase

Decided 2026-12-18. The database moves from the hosted Supabase project (now on the Free plan) to our own **second VPS** (Contabo VPS 4). That VPS holds the database only. Live, pair, OTA, audio and LIMS stay on 161.97.135.4 and are not touched.

**Standing rule:** the app talks to **`api.almahajja.app`**, never to a provider hostname or an IP. Any later server or provider move is then a data copy and a DNS change, with no app update.

## Facts measured on prod (2026-12-18, read-only)

| Item | Value |
|---|---|
| Postgres | 17.6 (local `pg_dump` 18 can read it) |
| Database size | 199 MB |
| `auth.users` | 14,669 |
| Extensions | pg_cron 1.6.4, pg_net 0.20.3, pgcrypto, uuid-ossp, pg_stat_statements, supabase_vault. Vault is empty. |
| Cron jobs | resume-nudges, streak-reminders, buddy-nudges, fanout-queue, push-queue, live-reminders, prune-notifications, weekly-goal-nudges |
| Code that calls an edge function by URL | `public.notify_push_on_notification`, and the `public.push_config` row (url and auth), used by `process_push_queue` |
| Auth | Anonymous on, phone on, SMTP through Resend, `jwt_exp` 21600, `site_url` https://almahajja.app |
| JWT signing | **ES256 in use** (asymmetric). The old HS256 secret is "previously used". |

### What the JWT situation means

- **Supabase's ES256 private key cannot be exported.** So "the same JWT secret" is not available. We do not need it, for three reasons:
  - **Refresh tokens are database rows** (`auth.refresh_tokens`, `auth.sessions`), and they move with the dump. When a student's access token expires, the app asks our GoTrue for a new one with the refresh token, and stays signed in.
  - **Access tokens issued just before the cut-over** (valid up to 6 h) are signed with Supabase's key. To keep them valid, add Supabase's *public* JWKS to our PostgREST and GoTrue key sets next to our own key. The public JWKS is at `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`.
  - **The anon key built into the app** is a legacy HS256 JWT. Builds on 1.1.8 or later receive a new URL and a new anon key by OTA. Older builds are sent to the store (see §7). So the legacy secret is optional: if the owner copies it from the dashboard (Settings → JWT Keys → Legacy JWT secret), old anon keys keep working as well.

## Server layout (DB VPS)

- Use the official `supabase/docker` compose, pinned to a release tag, and keep only these services:
  - `db` (Postgres 17);
  - `auth` (GoTrue);
  - `rest` (PostgREST);
  - `kong` (gateway);
  - `functions` (edge-runtime, which runs `supabase/functions/*`);
  - `meta` (for Studio);
  - `studio`, bound to 127.0.0.1 only and reached through an SSH tunnel.
- **Drop:** storage and imgproxy (files are on R2), realtime (unused), analytics, vector and supavisor (keep the footprint small).
- **Public entry:** Caddy or nginx with TLS for `api.almahajja.app` → kong:8000. Postgres is never exposed publicly. Firewall allows only 22, 80 and 443.
- **Backups:**
  - nightly `pg_dump -Fc`, kept 14 days;
  - a copy sent off the box (to the other VPS or R2);
  - a restore test once a month.

## Edge-function secrets to set (names only)

`SUPABASE_URL SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_ENDPOINT R2_BUCKET RESEND_API_KEY LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET LIVEKIT_ROOM_PREFIX PAIR_COORDINATOR_URL PAIR_SECRET CERT_FILES_BASE CERT_FILES_SECRET`

Values come from `.env` or from the hosted project's function secrets. Copy them from there; never write them into the repo.

## Local dry run — PASSED 2026-12-18

Run on the owner's PC with Docker, using the backup `db-backups/2026-12-18-1426-full`:

- **Stack:** `stack/` = upstream `supabase/docker` (commit in `stack/UPSTREAM`), with three edits marked `almahajja`:
  - per-function JWT exemptions (`FUNCTIONS_NO_VERIFY`);
  - `SUPABASE_JWKS` turned on for functions;
  - `env_file: ./functions.env`.
- **Env:** `node vps/db/make-env.mjs <public-url>` writes `stack/.env` and `stack/functions.env` (both gitignored).
  - **The app's current anon key keeps working:** `JWT_SECRET` is the hosted Legacy JWT secret, and the shipped anon key was checked against it.
  - **Pre-cut-over tokens still verify:** `JWT_JWKS` holds Supabase's public ES256 key plus the legacy secret.
- **Restore:** roles → schema → `filter-data.mjs` (drops `storage.*` and `auth.schema_migrations`) → data under `session_replication_role=replica`.
  - **Result:** **109 tables, 0 mismatches**: 14,671 users, 91,160 refresh tokens.
  - **Important:** `data.sql` already contains the auth data. Do **not** also load `auth_data.sql`.
- **post-restore.sql + cron_jobs.sql:** the push trigger and `push_config` now point at `http://api-gw:8000/functions/v1`, and 8 cron jobs are recreated.
  - **On a trial server, run `update cron.job set active=false`** until cut-over, so students get no double pushes.
- **Checks through the gateway (all 200):** anon REST, password sign-in of an existing account, `app_open` as that user, refresh, guest sign-in. Edge functions boot, and their own auth checks answer 401/403.

### Still open

- **Function secrets** not in `.env`: `RESEND_API_KEY` (also SMTP_PASS), `PAIR_COORDINATOR_URL`, `PAIR_SECRET`, `CERT_FILES_BASE`, `CERT_FILES_SECRET`.
  - The pair and cert values are on the live VPS, in those services' env.
  - The Resend key comes from the Resend dashboard (a new key is fine).
- **Email templates:** 13 custom templates and their subjects are exported to `stack/volumes/templates/` (`auth-config.json` holds the subjects and settings). GoTrue loads templates from URLs, so serve them over https and set `GOTRUE_MAILER_TEMPLATES_*` and `GOTRUE_MAILER_SUBJECTS_*`.
- **Not run locally:**
  - a real call with an ES256 token issued by hosted Supabase;
  - pushes;
  - R2 uploads;
  - live tokens.

## Run-book

1. **Backup (any time, no downtime):** put `SUPABASE_DB_URL` (session pooler, port 5432) in `.env.backup.local`, then run `bash vps/db/dump.sh`. The output goes to `../db-backups/<date>-full/`.
2. **Prepare the DB VPS:**
   - harden SSH;
   - install Docker;
   - set up the compose stack;
   - generate a new JWT secret, anon key and service key;
   - add Supabase's public JWKS to the key sets;
   - set Auth: SMTP Resend, anonymous on, phone on, `jwt_exp` 21600, `site_url`.
3. **Trial restore** (follow «Local dry run» above):
   - Run `vps/db/restore.sh <dump>`, then `post-restore.sql`, which:
     - sets the `push_config` url and auth;
     - recreates `notify_push_on_notification` with the new functions URL and service key;
     - checks the cron jobs.
   - Compare the counts with `counts.txt`.
4. **DNS:** `api.almahajja.app` → DB VPS, in Cloudflare. The certificate is issued on the server.
5. **Test** with a staging-style app build pointed at `api.almahajja.app`:
   - sign-in with an existing account, without signing in again;
   - guest;
   - playback;
   - quiz;
   - push;
   - certificate;
   - admin web.

   Students stay on Supabase meanwhile.
6. **Cut-over day (≈1 h, quiet hour):**
   - Stop writes on Supabase: maintenance flag, admin uploads paused.
   - Run a final `dump.sh`, then `restore.sh` and `post-restore.sql`, and compare the counts.
   - Publish the OTA with `EXPO_PUBLIC_SUPABASE_URL=https://api.almahajja.app` and the new anon key, for 1.1.8 and later.
   - Redeploy the admin web with the same values.
   - Update the URLs in `vps/certs`, `vps/go-site` and `vps/media-worker` env, then restart them.
7. **Older builds (below 1.1.8):**
   - Keep the Free Supabase project running, with no writes, and its update gate set to "update required" so those users see the store prompt.
   - Shut it down after a few weeks.
8. **After the move:**
   - apply the pending 0193 and 0194 on our server;
   - the audio CORS change;
   - continue م7.
