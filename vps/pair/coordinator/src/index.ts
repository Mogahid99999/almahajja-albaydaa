import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage } from 'node:http';
import { dirname } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { Coordinator, type State } from './core.js';
import type { Lecture } from './gates.js';
import { lectureOn } from './lectures.js';
import { procReader } from './load.js';
import { liveRooms } from './rooms.js';
import { seal, unseal } from './shared/pairSeal.js';

const need = (n: string): string => {
  const v = process.env[n];
  if (!v) throw new Error(`missing ${n}`);
  return v;
};
const log = (what: string, more: object = {}) => console.log(JSON.stringify({ at: new Date().toISOString(), what, ...more }));

const SECRET = need('PAIR_SECRET');
const PREFIX = need('ROOM_PREFIX'); // pstg_ · pprd_
// The recorder joins every room of these names by itself (vps/listener-rec).
if (!/^p(stg|prd)_$/.test(PREFIX)) throw new Error('ROOM_PREFIX must be pstg_ or pprd_');
const FILE = process.env.STATE_FILE ?? '/state/state.json';
const EDGE = process.env.EDGE_URL ?? ''; // …/functions/v1/pair-session
const METRICS = process.env.METRICS_URL ?? '';
const LECTURES = need('LECTURES_URL'), LECTURES_TOKEN = need('LECTURES_TOKEN'), LECTURE_PREFIXES = need('LECTURE_PREFIXES').split(',');

const rooms = liveRooms(need('PAIR_LIVE_URL'), need('PAIR_LIVE_KEY'), need('PAIR_LIVE_SECRET'), PREFIX);
const phones = new Map<string, WebSocket>();

// ── The state, on our disk: written whole, one at a time ────────────────────
let want: State | null = null, writing = false;
async function write() {
  if (writing) return;
  writing = true;
  while (want) {
    const s = JSON.stringify(want);
    want = null;
    try {
      await writeFile(`${FILE}.new`, s, { mode: 0o600 });
      await rename(`${FILE}.new`, FILE);
    } catch (e) {
      log('state not written', { e: String(e) });
    }
  }
  writing = false;
}
await mkdir(dirname(FILE), { recursive: true });
const was = await readFile(FILE, 'utf8').then((s) => JSON.parse(s) as State).catch((e) => {
  if ((e as { code?: string }).code !== 'ENOENT') log('state not read', { e: String(e) });
  return undefined;
});

/** Told to the edge function, which alone speaks to the database. */
async function edge<T>(body: object): Promise<T> {
  const r = await fetch(EDGE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ back: await seal(SECRET, 'back', body, 60) }), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`edge ${r.status}`);
  return (await r.json()) as T;
}

const c = new Coordinator({
  now: Date.now, secret: SECRET, url: need('PAIR_LIVE_PUBLIC_URL'), rooms, log,
  send: (u, m) => phones.get(u)?.send(JSON.stringify(m)),
  save: (s) => { want = s; queueMicrotask(write); },
  call: (u, id) => { if (EDGE) edge({ op: 'call', to: u, id }).catch((e) => log('not told', { e: String(e) })); },
}, was);

// ── What is read of the machine, every five seconds ─────────────────────────
const drops = async () => {
  if (!METRICS) return 0;
  const t = await (await fetch(METRICS, { signal: AbortSignal.timeout(4000) })).text();
  return Number(/^livekit_node_packet_total\{[^}]*type="dropped"[^}]*\} (\S+)/m.exec(t)?.[1] ?? 0);
};
const read = procReader(drops);
const errs = new Map<string, number>();
/** One line a minute for what keeps failing. */
const fail = (what: string) => (e: unknown) => {
  if (Date.now() - (errs.get(what) ?? 0) > 60_000) { errs.set(what, Date.now()); log(what, { e: String(e) }); }
};
const five = () => {
  read().then((s) => s && c.sample(s)).catch((e) => { c.sample(null); fail('load not read')(e); });
  lectureOn(LECTURES, LECTURES_TOKEN, LECTURE_PREFIXES).then((on) => c.lectures(on)).catch(fail('lectures not known'));
  rooms.list().then((m) => c.rooms(m)).catch(fail('rooms not listed'));
};
const schedule = () => { if (EDGE) edge<{ soon: Lecture[] }>({ op: 'soon' }).then((r) => c.schedule(r.soon)).catch(fail('schedule not read')); };
five(); schedule();
setInterval(five, 5000);
setInterval(schedule, 30 * 60_000);
setInterval(() => c.tick(), 1000);

// ── The door ────────────────────────────────────────────────────────────────
const body = (req: IncomingMessage) => new Promise<string>((ok, no) => {
  let s = '';
  req.on('data', (d) => { s += d; if (s.length > 20_000) { no(new Error('too long')); req.destroy(); } }).on('end', () => ok(s)).on('error', no);
});
const http = createServer((req, res) => {
  const out = (n: number, o: object) => { res.writeHead(n, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method === 'GET' && req.url === '/health') return out(200, { ok: true });
  if (req.method !== 'POST' || req.url !== '/edge') return out(404, {});
  body(req).then(async (s) => {
    const m = await unseal<{ op: string; id?: string; set?: unknown }>(SECRET, 'edge', s);
    if (!m) return out(403, {});
    if (m.op === 'decline' && m.id) c.decline(m.id);
    else if (m.op === 'set') { c.change(m.set); if ((m.set as { big?: unknown })?.big) schedule(); }
    else if (m.op === 'kill') return out(200, { n: c.kill(), ...c.view() });
    else if (m.op !== 'get') return out(400, {});
    out(200, c.view());
  }).catch(() => out(400, {}));
});

const ws = new WebSocketServer({ server: http, path: '/ws', maxPayload: 9000 });
ws.on('connection', (s: WebSocket & { live?: boolean }) => {
  if (ws.clients.size > 400) return s.close(1013);
  let user: string | null = null, asked = false, n = 0;
  const first = setTimeout(() => user || s.close(4001), 10_000);
  s.live = true;
  s.on('pong', () => { s.live = true; });
  s.on('error', () => {});
  s.on('message', (raw) => {
    let m: Record<string, unknown>;
    try { m = JSON.parse(String(raw)); } catch { return s.close(1003); }
    if (!m || typeof m !== 'object') return s.close(1003);
    if (++n > 2000) return s.close(1008);
    if (user) return void (phones.get(user) === s && c.says(user, m));
    if (asked || m.t !== 'hello') return s.close(1008);
    asked = true;
    // The socket must be in its place before the first word is said to it.
    void unseal<{ u: string }>(SECRET, 'ticket', m.note).then(async (t) => t ?? (await unseal<{ u: string }>(SECRET, 'resume', m.note))).then(async (t) => {
      if (!t?.u || s.readyState !== s.OPEN) return s.close(4003);
      const old = phones.get(t.u);
      user = t.u;
      phones.set(user, s);
      if (old && old !== s) old.close(4002); // the same student on another phone or an older connection
      if ((await c.hello(m.note)) === null) { if (phones.get(user) === s) phones.delete(user); s.close(4003); }
      else if (phones.get(user) !== s && !phones.has(user)) c.gone(user); // closed while we were answering
    });
  });
  s.on('close', () => {
    clearTimeout(first);
    if (user && phones.get(user) === s) { phones.delete(user); c.gone(user); }
  });
});
setInterval(() => ws.clients.forEach((s: WebSocket & { live?: boolean }) => { if (!s.live) return s.terminate(); s.live = false; s.ping(); }), 30_000);

http.listen(Number(process.env.PORT ?? 8080), () => log('ready', { prefix: PREFIX, on: was?.pairs.length ?? 0 }));
for (const g of ['SIGTERM', 'SIGINT'] as const) process.on(g, () => { ws.clients.forEach((s) => s.close(1012)); http.close(); setTimeout(() => process.exit(0), 300); });
