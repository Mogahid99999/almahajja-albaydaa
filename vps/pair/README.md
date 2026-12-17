# «التسميع المشترك» on the VPS — /opt/almahajja-pair

Two services (docs/HIFZ-TRD.md 11, capacity report v6):

| Container | What | Reached by |
|---|---|---|
| `almahajja-pair-live` | LiveKit v1.13.7 for the companions' voice only; 2 per room, no recording, no Redis | signaling: tunnel `pair-live[-stg].almahajja.app` → `http://almahajja-pair-live:7880`; media: host `7883/tcp`, `7884/udp` |
| `almahajja-pair-coordinator-stg` | the waiting line, the gates, the session clock (`vps/pair/coordinator`) | tunnel `pair-stg.almahajja.app` → `http://almahajja-pair-coordinator-stg:8080` (`/ws`, `/edge`, `/health`) |

Shared-VPS rules: this folder only, network `almahajja_net`, these names only; the
lectures' LiveKit always wins (cpu_shares 128, hard cpu/mem limits, the coordinator
closes the door while a lecture is on). Every change here needs the owner's approval.

## secrets/ (mode 600, never in git)

- `pair-keys.yaml`: `<key id>: <secret>`, one line, for the voice server.
- `coordinator-stg.env`:
  `PAIR_SECRET` (same value as the Supabase function secret), `ROOM_PREFIX=pstg_`,
  `PAIR_LIVE_KEY`, `PAIR_LIVE_SECRET` (from pair-keys.yaml),
  `PAIR_LIVE_PUBLIC_URL=wss://pair-live-stg.almahajja.app`,
  `EDGE_URL=https://<staging ref>.supabase.co/functions/v1/pair-session`,
  `LECTURES_TOKEN` (a token of the lectures' server that may only list rooms),
  `LECTURE_PREFIXES` (the lectures' room prefixes, comma-separated).

Supabase (staging) function secrets: `PAIR_SECRET`, `PAIR_COORDINATOR_URL=https://pair-stg.almahajja.app`.

## Deploy

```sh
# on the dev machine
docker build -t almahajja-pair-coordinator:2026.12.18-1 vps/pair/coordinator
docker save almahajja-pair-coordinator:2026.12.18-1 | gzip | ssh root@VPS 'gunzip | docker load'
scp vps/pair/livekit.yaml vps/pair/docker-compose.yml root@VPS:/opt/almahajja-pair/
# on the VPS
cd /opt/almahajja-pair && PAIR_TAG=2026.12.18-1 docker compose up -d
ufw allow 7883/tcp && ufw allow 7884/udp
docker logs --tail 50 almahajja-pair-coordinator-stg   # «listening», then the schedule read
```

Then add the two tunnel hostnames in the existing `almahajja-admin` tunnel, and deploy
`pair-session` and `pair-admin` to staging. Check: `/health` through the tunnel, the admin
page «التسميع المشترك» shows the state, and two test phones meet.

## Rollback

`docker compose down` (the state volume `almahajja_pairstate_stg` keeps the line and the
settings), remove the two tunnel hostnames, `ufw delete allow 7883/tcp` and `7884/udp`.
The app says «متوقف مؤقتًا» while the coordinator cannot be reached; nothing else depends on it.
