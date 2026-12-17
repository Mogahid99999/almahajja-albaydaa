// The whole of the coordinator's decisions, with the clock, the rooms and the
// sockets handed to it: `tick` is called every second, and the tests call it
// with a clock of their own. No timer here, and nothing of the database.
//
// A pair goes: waiting for the other → in the queue (both phones connected) →
// called (both answer by themselves) → on (a room) → ended (a signed receipt).

import { closed, gate, type Lecture, type Why } from './gates.js';
import { Load, type Quality, type Sample } from './load.js';
import { K, mergeSettings, settings0, type Numbers, type Settings } from './settings.js';
import { seal, unseal, type Receipt, type Ticket } from './shared/pairSeal.js';

/** Why it ended. left: one of them ended it · time · conn: the connection was lost · admin ·
 *  the rest never began: cancel, declined, late (no answer), away, long (waited the whole time), full (queue), off, other (another request), none (nobody entered), one (one entered), rooms (the voice server) */
export type End = 'left' | 'time' | 'conn' | 'admin' | 'cancel' | 'declined' | 'late' | 'away' | 'long' | 'full' | 'off' | 'other' | 'none' | 'one' | 'rooms';
type Two<T> = [T, T];

export interface Pair {
  id: string;
  u: Two<string>;
  st: 'wait' | 'queue' | 'call' | 'on';
  born: number;
  waited: number; // in the queue, lectures left out
  why: Why;
  gone: Two<number>; // since when its phone is not connected; 0 = connected
  told: number; // when the absent was told that the turn came
  callAt: number;
  yes: Two<boolean>;
  from: number;
  inn: Two<boolean>; // in the room
  ever: Two<boolean>;
  out: Two<number>; // since when not in the room
  both: number; // ms together
  seen: number; // when the rooms were last read
}
export interface Done {
  id: string;
  u: Two<string>;
  at: number;
  why: End;
  by: string;
  receipt: string;
  sec: number;
}
export interface State {
  set: Settings;
  pairs: Pair[];
  done: Done[];
  cut: { until: number };
  gone: number; // when the last lecture ended
  soon: Lecture[];
}

export interface Rooms {
  open(id: string): Promise<void>;
  close(id: string): Promise<void>;
  token(id: string, who: 'a' | 'b'): Promise<string>;
  /** Who is in each of our rooms. */
  list(): Promise<Map<string, string[]>>;
}
export interface Deps {
  now(): number;
  secret: string;
  url: string; // of the voice server, for the phones
  rooms: Rooms;
  send(user: string, msg: object): void;
  save(s: State): void;
  /** One notification: your turn came. */
  call(user: string, id: string): void;
  log(what: string, more?: object): void;
}

const DAY = 86_400_000;
const has = (p: { u: Two<string> }, user: string) => p.u.includes(user);
const side = (p: { u: Two<string> }, user: string): 0 | 1 => (p.u[0] === user ? 0 : 1);

export class Coordinator {
  set: Settings;
  load: Load;
  private pairs: Pair[]; // the waiting in their order, then whatever is on
  private done: Done[];
  private cut: { until: number };
  private lecture = { on: false, known: 0, gone: 0 };
  private soon: Lecture[];
  private last = 0;
  private starts: number[] = [];
  private q = new Map<string, Quality>();
  private sent = new Map<string, string>();
  private killAt = 0;
  private prev = 0;
  private busy = new Set<string>();

  constructor(private d: Deps, s?: Partial<State>) {
    const now = d.now();
    this.set = mergeSettings(settings0(), s?.set);
    // After a restart every socket is gone, and everyone keeps his place.
    this.pairs = (s?.pairs ?? []).map((p) => ({ ...p, st: p.st === 'call' ? 'queue' : p.st, gone: [now, now], yes: [false, false], callAt: 0, seen: now }));
    this.done = s?.done ?? [];
    this.cut = s?.cut ?? { until: 0 };
    this.soon = s?.soon ?? [];
    this.lecture.gone = s?.gone ?? 0;
    this.load = new Load(() => this.k, now);
    this.prev = now;
  }

  get k(): Numbers {
    return { ...K, ...this.set.k };
  }
  private get on(): Pair[] {
    return this.pairs.filter((p) => p.st === 'on');
  }
  private get queue(): Pair[] {
    return this.pairs.filter((p) => p.st === 'queue' || p.st === 'call');
  }
  get cap(): number {
    return this.d.now() < this.cut.until ? Math.max(1, this.set.cap - this.k.cut) : this.set.cap;
  }
  private keep(): void {
    this.d.save({ set: this.set, pairs: this.pairs, done: this.done, cut: this.cut, gone: this.lecture.gone, soon: this.soon });
  }

  // ── The phones ──────────────────────────────────────────────────────────────

  /** A phone connected with its ticket, or came back with what we gave it. Who it is, or null. */
  async hello(note: unknown): Promise<string | null> {
    const now = this.d.now();
    const t = (await unseal<Ticket>(this.d.secret, 'ticket', note, now)) ?? (await unseal<Ticket>(this.d.secret, 'resume', note, now));
    if (!t || typeof t.id !== 'string' || t.a === t.b || (t.u !== t.a && t.u !== t.b)) return null;
    const me = t.u;
    this.sent.delete(me);
    const old = this.done.find((x) => x.id === t.id && has(x, me));
    if (old) {
      this.tellEnd(old, me);
      return me;
    }
    let p = this.pairs.find((x) => x.id === t.id);
    if (p && (p.u[0] !== t.a || p.u[1] !== t.b)) return null;
    if (!p) {
      const other = this.pairs.find((x) => has(x, me));
      if (other?.st === 'on') {
        this.d.send(me, { t: 'end', id: t.id, why: 'other' satisfies End });
        return me;
      }
      if (other) this.end(other, 'other', me);
      p = { id: t.id, u: [t.a, t.b], st: 'wait', born: now, waited: 0, why: '', gone: [now, now], told: 0, callAt: 0, yes: [false, false], from: 0, inn: [false, false], ever: [false, false], out: [0, 0], both: 0, seen: 0 };
      this.pairs.push(p);
      if (closed(this.set, now)) {
        this.end(p, 'off', '');
        return me;
      }
    }
    p.gone[side(p, me)] = 0;
    if (p.st === 'wait' && !p.gone[0] && !p.gone[1]) {
      if (this.queue.length >= this.k.queueMax) {
        this.end(p, 'full', '');
        return me;
      }
      p.st = 'queue';
      // The order is that of completing the pair, not of the first phone.
      this.pairs = [...this.pairs.filter((x) => x !== p), p];
    }
    p.told = 0;
    this.d.send(me, { t: 'hi', id: p.id, resume: await seal(this.d.secret, 'resume', { id: p.id, a: p.u[0], b: p.u[1], u: me }, 86_400, now) });
    if (p.st === 'on') await this.go(p, me);
    this.keep();
    this.tell();
    return me;
  }

  gone(user: string): void {
    const p = this.pairs.find((x) => has(x, user));
    this.q.delete(user);
    this.sent.delete(user);
    if (p) p.gone[side(p, user)] ||= this.d.now();
    this.tell();
  }

  async says(user: string, m: Record<string, unknown>): Promise<void> {
    const p = this.pairs.find((x) => has(x, user));
    if (!p) return;
    const i = side(p, user);
    if (m.t === 'q' && typeof m.loss === 'number' && typeof m.rtt === 'number') this.q.set(user, { loss: m.loss, rtt: m.rtt, at: this.d.now() });
    else if (m.t === 'yes' && p.st === 'call') {
      p.yes[i] = true;
      if (p.yes[0] && p.yes[1]) await this.begin(p);
    } else if (m.t === 'join' && p.st === 'on') {
      // The voice server may have lost the room (restarted): opening an open one changes nothing.
      await this.d.rooms.open(p.id).catch((e) => this.d.log('room not opened', { id: p.id, e: String(e) }));
      await this.go(p, user);
    }
    else if (m.t === 'bye') this.end(p, p.st === 'on' ? 'left' : 'cancel', user);
  }

  /** The invited turned it down (told by the edge function). */
  decline(id: string): void {
    const p = this.pairs.find((x) => x.id === id && x.st === 'wait');
    if (p) this.end(p, 'declined', p.u[1]);
  }

  // ── Beginning ───────────────────────────────────────────────────────────────

  private async begin(p: Pair): Promise<void> {
    if (p.st !== 'call' || this.busy.has(p.id)) return;
    this.busy.add(p.id);
    try {
      await this.d.rooms.open(p.id);
    } catch (e) {
      this.d.log('room not opened', { id: p.id, e: String(e) });
      this.busy.delete(p.id);
      if (p.st === 'call') Object.assign(p, { st: 'queue', callAt: 0, yes: [false, false] });
      this.last = this.d.now(); // not at once again
      return;
    }
    this.busy.delete(p.id);
    if (!this.pairs.includes(p)) return void this.close(p.id); // cancelled meanwhile
    const now = this.d.now();
    Object.assign(p, { st: 'on', from: now, seen: now, out: [now, now] });
    this.starts.push(now);
    this.last = now;
    this.keep();
    this.d.log('began', { id: p.id, on: this.on.length });
    await Promise.all(p.u.map((u, i) => (p.gone[i] ? undefined : this.go(p, u))));
    this.tell();
  }

  private async go(p: Pair, user: string): Promise<void> {
    try {
      const token = await this.d.rooms.token(p.id, side(p, user) ? 'b' : 'a');
      this.d.send(user, { t: 'go', id: p.id, url: this.d.url, token, left: p.from + this.k.session - this.d.now(), bitrate: this.k.bitrate });
    } catch (e) {
      this.d.log('no token', { id: p.id, e: String(e) });
    }
  }

  private close(id: string): void {
    this.d.rooms.close(id).catch((e) => this.d.log('room not closed', { id, e: String(e) }));
  }

  private end(p: Pair, why: End, by: string): void {
    if (!this.pairs.includes(p)) return;
    const now = this.d.now();
    this.pairs = this.pairs.filter((x) => x !== p);
    const x: Done = { id: p.id, u: p.u, at: now, why, by, receipt: '', sec: Math.round(p.both / 1000) };
    this.done.push(x);
    if (p.st === 'on') {
      this.close(p.id);
      const r: Receipt = { id: p.id, a: p.u[0], b: p.u[1], from: Math.round(p.from / 1000), to: Math.round(now / 1000), sec: x.sec, why };
      this.d.log('ended', { id: p.id, why, sec: x.sec, on: this.on.length });
      void seal(this.d.secret, 'receipt', r, 60 * 86_400, now).then((s) => {
        x.receipt = s;
        this.keep();
        for (const u of p.u) this.tellEnd(x, u);
      });
    } else for (const u of p.u) this.tellEnd(x, u);
    for (const u of p.u) {
      this.q.delete(u);
      this.sent.delete(u);
    }
    this.keep();
    this.tell();
  }

  private tellEnd(x: Done, user: string): void {
    this.d.send(user, { t: 'end', id: x.id, why: x.why, me: x.by === user, sec: x.sec, receipt: x.receipt, msg: x.why === 'off' ? this.set.msg : '' });
  }

  // ── What comes from the server itself ───────────────────────────────────────

  lectures(on: boolean): void {
    const now = this.d.now();
    if (this.lecture.on && !on) {
      this.lecture.gone = now;
      this.keep();
    }
    Object.assign(this.lecture, { on, known: now });
  }

  schedule(L: Lecture[]): void {
    this.soon = L;
    this.keep();
  }

  sample(x: Sample | null): void {
    this.load.push(x, this.d.now());
  }

  /** Who is in the rooms now; a room of ours that belongs to no session is closed. */
  rooms(m: Map<string, string[]>): void {
    const now = this.d.now();
    for (const id of m.keys()) if (!this.pairs.some((p) => p.id === id) && !this.busy.has(id)) this.close(id);
    for (const p of this.on) {
      const r = m.get(p.id) ?? [], was = p.inn[0] && p.inn[1];
      (['a', 'b'] as const).forEach((w, i) => {
        const here = r.includes(w);
        if (here) p.ever[i] = true;
        if (!here && (p.inn[i] || !p.out[i])) p.out[i] = now;
        if (here) p.out[i] = 0;
        p.inn[i] = here;
      });
      if (was && p.inn[0] && p.inn[1]) p.both += now - p.seen;
      p.seen = now;
    }
  }

  // ── Every second ────────────────────────────────────────────────────────────

  tick(): void {
    const now = this.d.now(), dt = Math.min(5000, now - this.prev), k = this.k; // a pause of ours is not their waiting
    this.prev = now;
    this.starts = this.starts.filter((t) => t > now - 60_000);
    this.done = this.done.filter((x) => x.at > now - DAY);

    if (this.killAt && now >= this.killAt) {
      this.killAt = 0;
      for (const p of this.on) this.end(p, 'admin', '');
    }
    for (const p of this.on) {
      const [a, b] = p.out;
      if (now - p.from >= k.session) this.end(p, 'time', '');
      else if (!p.ever[0] && !p.ever[1]) now - p.from >= k.nobody && this.end(p, 'none', '');
      else if (!p.ever[0] || !p.ever[1]) now - p.from >= k.alone && this.end(p, 'one', '');
      else if (a && b) now - Math.max(a, b) >= k.dropBoth && this.end(p, 'conn', '');
      else if ((a || b) && now - (a || b) >= k.dropOne) this.end(p, 'conn', p.u[a ? 0 : 1]);
    }

    this.load.sound(this.on.map((p) => p.u.flatMap((u) => this.q.get(u) ?? [])), now);
    if (this.load.soundBad && now >= this.cut.until) {
      this.cut = { until: (Math.floor((now + 3 * 3_600_000) / DAY) + 1) * DAY - 3 * 3_600_000 }; // until midnight in Makkah
      this.d.log('sound is bad: fewer seats until tomorrow', { cap: this.cap });
      this.keep();
    }

    for (const p of this.pairs) if (p.st === 'wait' && now - p.born >= k.answer) this.end(p, 'late', '');

    const calling = this.pairs.filter((p) => p.st === 'call');
    const why = gate({
      now, k, set: this.set, cap: this.cap, lecture: this.lecture, soon: this.soon, last: this.last,
      ends: [...this.on.map((p) => p.from + k.session), ...calling.map(() => now + k.session)],
      pace: this.killAt ? 0 : this.load.pace(now, this.starts.length),
    });
    for (const p of calling) {
      if (why === 'off' || why === 'live') Object.assign(p, { st: 'queue', callAt: 0, yes: [false, false] }); // a lecture began: back to his place
      else if (now - p.callAt >= k.call && !this.busy.has(p.id)) {
        // One of the two did not answer: absent from now on, unless it comes back.
        p.yes.forEach((y, i) => { if (!y) p.gone[i] ||= now - k.keep; });
        Object.assign(p, { st: 'queue', callAt: 0, yes: [false, false] });
      }
    }
    for (const p of this.queue) {
      if (why !== 'live' && why !== 'cool') p.waited += dt;
      p.why = why;
      if (p.waited >= k.waitMax) this.end(p, 'long', '');
    }
    if (!why && !this.pairs.some((p) => p.st === 'call')) this.next(now);
    this.tell();
  }

  /** The first pair in order whose two phones are here. The absent is told once, and passed over once. */
  private next(now: number): void {
    const k = this.k;
    for (const p of this.queue) {
      if (!p.gone[0] && !p.gone[1]) {
        Object.assign(p, { st: 'call', callAt: now, yes: [false, false] });
        for (const u of p.u) this.d.send(u, { t: 'call', id: p.id });
        return;
      }
      const away = p.u.filter((_, i) => p.gone[i] && now - p.gone[i]! >= k.keep);
      if (!away.length) continue; // closed a moment ago
      if (!p.told) {
        p.told = now;
        for (const u of away) this.d.call(u, p.id);
        this.keep();
      } else if (now - p.told >= (this.last > p.told ? k.grace : k.answer)) this.end(p, 'away', away[0]!); // another went first, or none was ready
    }
  }

  /** Every phone hears of its state when it changes, and only then. */
  private tell(): void {
    const line = this.queue;
    for (const p of this.pairs)
      p.u.forEach((u, i) => {
        if (p.gone[i]) return;
        const m = JSON.stringify({
          t: 'st', id: p.id, st: p.st, why: p.st === 'queue' && p.why !== 'pace' ? p.why : '', pos: line.indexOf(p) + 1,
          mate: p.st === 'on' ? p.inn[1 - i] : !p.gone[1 - i], told: !!p.told, msg: p.why === 'off' ? this.set.msg : '',
        });
        if (this.sent.get(u) === m) return;
        this.sent.set(u, m);
        this.d.send(u, JSON.parse(m));
      });
  }

  // ── The admin ───────────────────────────────────────────────────────────────

  view(): object {
    const now = this.d.now(), k = this.k;
    const why = gate({ now, k, set: this.set, cap: this.cap, lecture: this.lecture, soon: this.soon, last: 0, ends: this.on.map((p) => p.from + k.session), pace: this.load.reason(now) ? 0 : 1 });
    return {
      now, why, set: this.set, cap: this.cap, cut: now < this.cut.until ? this.cut.until : 0, on: this.on.length, queue: this.queue.length,
      cpu: Math.round(this.load.mean() * 100), reason: this.load.reason(now), lecture: this.lecture.on, soon: this.soon, kill: this.killAt, k,
    };
  }

  change(raw: unknown): void {
    this.set = mergeSettings(this.set, raw);
    if (raw && typeof raw === 'object' && 'cap' in raw) this.cut = { until: 0 }; // decided by a person
    this.keep();
    this.tick();
  }

  /** Emergency: no more begin, the phones are told to save, and ten seconds later every room closes. How many. */
  kill(): number {
    const n = this.on.length;
    this.set = { ...this.set, on: false };
    if (n && !this.killAt) {
      this.killAt = this.d.now() + this.k.kill;
      for (const p of this.on) for (const u of p.u) this.d.send(u, { t: 'kill', in: this.k.kill });
    }
    this.d.log('emergency', { n });
    this.keep();
    return n;
  }
}
