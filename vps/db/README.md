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

### Also proven locally (2026-12-18, second pass)

- **Sessions survive:** a real ES256 token issued by hosted Supabase is accepted by Auth and REST
  (Auth needed `GOTRUE_JWT_KEYS`: HS256 legacy key signs, the hosted ES256 public key verifies).
  New tokens carry `kid: legacy-hs256`, so the REST key set has the same `kid`.
- **All keys work:** anon JWT, `sb_publishable_…`, `sb_secret_…` (the certs service uses it; the
  gateway maps them via `ANON_KEY_ASYMMETRIC` / `SERVICE_ROLE_KEY_ASYMMETRIC`), forged → 401.
- **Email:** the two custom templates (recovery, email change) are served to Auth by the internal
  `mail-templates` service; a recovery mail caught by a local catcher had the Arabic subject,
  sender «المحجة البيضاء» <no-reply@almahajja.app> and the 6-digit code.
- **Functions:** r2-read-url gave a signed link and R2 served the file; r2-upload-url, live-token,
  certificate-files, pair-session all pass the auth gate and reach their own checks.
- **Backups:** `server/backup.sh` (20 MB encrypted) and `server/restore-test.sh` (restored into a
  scratch DB, counts equal) ran on the local stack.
- **`server/load.sh`** (wipe → restore → post-restore → cron → exact counts): 109 tables, 0 mismatches.
- **Session key pinned:** supabase-js names the stored session after the API host. Changing the URL
  alone would sign every phone out, so `session-key-patch.mjs` pins `sb-<ref>-auth-token`
  (done in the branch, test `sessionStorageKey.test.ts`; applied to each cut-over OTA).

## Run-book (scripts)

Everything is one script, run from Git Bash on the PC at the repo root: `bash vps/db/migrate.sh <step>`.

| Step | What it does | Changes prod? |
|---|---|---|
| `key` | installs `~/.ssh/almahajja_db_ed25519.pub` on the DB VPS (password from `.env` once), prints the server specs | no |
| `prepare` | `make-env` for `https://api.almahajja.app`, sends the kit + our functions to `/opt/almahajja-db`, runs `server/setup.sh` (updates, ufw 22/80/443, fail2ban, swap, Docker, Caddy TLS, key-only SSH, backup cron), DNS `api` → server (DNS only, ttl 60), checks https, copies the backup passphrase to `../db-backups/backup-passphrase.txt` | no |
| `trial` | fresh prod dump (read-only) → `server/load.sh` with cron OFF → API tests incl. a hosted token → one backup to R2 | no |
| `cutover` | uploads the cut-over OTAs if needed, then: hosted `min_app_version` 1.1.8 + cron off + **read-only** → final dump → load with cron ON → tests → OTA live for 1.1.8/1.1.9/1.1.10 → certs, media-worker, pair-coordinator, go-site on 161.97.135.4 re-pointed (backups `*.bak-cutover-<ts>`) → admin web re-pointed in place (`admin-web-repoint.mjs`, same build) → optional `.env` line | **yes** (~1 h freeze) |
| `rollback` | hosted writable + cron + min version back, new server cron off, OTA back, services/go-site/admin back | yes |
| `status` / `smoke` | what runs where / the API tests (`API=http://localhost:8000` for the local stack) | no |

Before cut-over day: `node vps/db/cutover-ota.mjs prep` (worktrees `../ota-cutover-<v>` from each live
update's commit, session key pinned, URL changed, local export checked). After cut-over, by hand:
EAS production env `EXPO_PUBLIC_SUPABASE_URL=https://api.almahajja.app` before the next store build.
Staging stays on hosted Supabase. Hosted prod stays read-only, so builds older than 1.1.8 see «update».
Admins sign in once more on the web (the browser's session key follows the URL there).

## Manual run-book (what the script does, for reference)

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

## Shared-server mode (DB stack on the current live VPS)
`SHARED=1 bash vps/db/migrate.sh key|prepare|trial|cutover` runs the same steps on 161.97.135.4 with our existing
SSH key and `server/setup-shared.sh` instead of `setup.sh`. It never upgrades packages, never touches firewall/SSH/
fail2ban, never restarts Docker. It adds: 4 GB swap (if none), per-container memory caps and log rotation
(`server/docker-compose.shared.yml`, enabled by `COMPOSE_FILE` in the server `.env`), backups + cron.
Ingress: `INGRESS=tunnel` (default) → container `almdb-front:8080` behind the existing Cloudflare tunnel (owner adds one
public hostname `api.almahajja.app` in Zero Trust; `/pg` and `/analytics` are blocked by the front);
`INGRESS=caddy` only once the LIMS proxy no longer owns ports 80/443.
Nothing here has been run on the server.

## Lessons from the 2026-12-18 move (read before any restore)
- **A restore is wider than its source.** A dump restore creates objects under the server's default privileges (anon /
  authenticated / service_role get table rights and EXECUTE) and `pg_dump` only records what an object HAS, so the
  dump's `REVOKE ... FROM PUBLIC` never takes those back. After loading from another Supabase run
  `node vps/db/acl-sync.mjs diff` (and `sql` → apply); after restoring from our own backup replay the
  `*.acl.sql` that `backup.sh` puts in every archive. `restore-test.sh` now checks the privileges too.
- **Triggers on `auth.users` are not in the dump** (`on_auth_user_created`, `auth_users_phone_guard`,
  `on_auth_user_registered_sync_profile`): without them new accounts get no profile. Re-create them from
  `pg_get_triggerdef` of the source. `node scripts/security-check.mjs` catches both problems; run it after every load.
- The SSH session of a long `docker run` inside a remote script can stay open after the script ended: run
  `dump-remote.sh` with a timeout or watch the server, do not wait for the SSH call to return.
- `migrate.sh cutover` can be resumed after the freeze + dump with `RESUME_C`, `RESUME_DUMP` (and `SKIP_LOAD=1`).
- `cron.job` cannot be updated directly by the API role: use `cron.alter_job(jobid, active := ...)`.

## After the cut-over (2026-12-19)
- Hosted prod (read-only): policy `app_config_version_read_anon` lets `anon` read only the four version keys. Reason: read-only GoTrue cannot refresh or create sessions (guest sign-in → 500), so builds ≤1.1.6 reached UpdateGate session-less and read nothing. Now they show «يتوفر إصدار جديد». Undo: `drop policy app_config_version_read_anon on public.app_config` inside `begin; set transaction read write; … commit;`.
- 1.1.7 has expo-updates: cut-over OTA published + live (`OTA_RUNTIMES=1.1.7 node vps/db/cutover-ota.mjs …`, base 4fbf887 = its live update). Rollback: `OTA_RUNTIMES=1.1.7 node vps/db/cutover-ota.mjs rollback`.
