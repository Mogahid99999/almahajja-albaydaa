# «التسميع المشترك» on the VPS — /opt/almahajja-pair

Two services (docs/HIFZ-TRD.md 11, capacity report v6):

| Container | What | Reached by |
|---|---|---|
| `almahajja-pair-live` | LiveKit v1.13.7 for the companions' voice only, both environments (rooms `pstg_` / `pprd_`); 2 per room, no recording, no Redis | signaling: tunnel `pair-live.almahajja.app` → `http://almahajja-pair-live:7880`; media: host `7883/tcp`, `7884/udp` (Docker publishes them; ufw is not involved, as for the lectures) |
| `almahajja-pair-coordinator-stg` / `almahajja-pair-coordinator` | the waiting line, the gates, the session clock (`vps/pair/coordinator`) | tunnel `pair-stg.almahajja.app` / `pair.almahajja.app` → `:8080` (`/ws`, `/edge`, `/health`) |

Shared-VPS rules: this folder only, network `almahajja_net`, these names only; the
lectures' LiveKit always wins (cpu_shares 128, hard cpu/mem limits, the coordinator
closes the door while a lecture is on). Every change here needs the owner's approval.

## secrets/ (mode 600, never in git)

- `pair-keys.yaml`: `<key id>: <secret>`, one line, for the voice server.
- `coordinator-stg.env` and `coordinator-prd.env` (`ROOM_PREFIX=pprd_`, the production ref and secret):
  `PAIR_SECRET` (same value as the Supabase function secret), `ROOM_PREFIX=pstg_`,
  `PAIR_LIVE_KEY`, `PAIR_LIVE_SECRET` (from pair-keys.yaml),
  `PAIR_LIVE_PUBLIC_URL=wss://pair-live.almahajja.app`,
  `EDGE_URL=https://<staging ref>.supabase.co/functions/v1/pair-session`,
  `LECTURES_TOKEN` (a token of the lectures' server, key almahajja_int, that may only list rooms; **expires 2028-01-21**: renew before, or no session starts),
  `LECTURE_PREFIXES` (the lectures' room prefixes, comma-separated).

Supabase function secrets per project: `PAIR_SECRET`, `PAIR_COORDINATOR_URL` (`https://pair-stg.almahajja.app` / `https://pair.almahajja.app`). `.env` here holds `PAIR_TAG` (the coordinator image).

## Deploy

```sh
# on the dev machine
docker build -t almahajja-pair-coordinator:<tag> vps/pair/coordinator
docker save almahajja-pair-coordinator:2026.12.18-1 | gzip | ssh root@VPS 'gunzip | docker load'
scp vps/pair/livekit.yaml vps/pair/docker-compose.yml root@VPS:/opt/almahajja-pair/
# on the VPS
cd /opt/almahajja-pair && echo PAIR_TAG=2026.12.18-1 > .env && docker compose up -d
docker logs --tail 50 almahajja-pair-coordinator-stg   # «listening», then the schedule read
```

Then add the two tunnel hostnames in the existing `almahajja-admin` tunnel, and deploy
`pair-session` and `pair-admin` to staging. Check: `/health` through the tunnel, the admin
page «التسميع المشترك» shows the state, and two test phones meet.

## Rollback

`docker compose down` (the state volumes `almahajja_pairstate_{stg,prd}` keep the line and the
settings), remove the three tunnel hostnames and their DNS records (tunnel config before: kept by the deployer).
The app says «متوقف مؤقتًا» while the coordinator cannot be reached; nothing else depends on it.
