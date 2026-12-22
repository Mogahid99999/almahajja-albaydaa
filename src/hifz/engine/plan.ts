/**
 * The day's portion: new, near, cycles, dates, far — the approved prototype's
 * rules (hifz-design-concepts/src/rev.js with F's changes), as pure functions
 * over a state and a day. Pages are «faces»; an ayah given to one part of the
 * day is not given again to a later one. Checked against the prototype itself:
 * __tests__/golden.test.ts.
 */
import { AYAH_COUNT, hizbStart, juzStart, pageOf, pageStart, suraOf, suraStart, weekday } from './quran';
import { both, byPage, faces, juzCount, minus, norm, ofSorted, size, some, union, weightOf, type Seg, type Segs } from './segs';

export type Range = { a: number; b: number; st: 'kept' | 'learn'; str: number; last: number };
export type Direction = 'juz' | 'sura' | 'fwd';
export type Wird = {
  /** The last ayah of the student's progress, or null. */
  pos: number | null;
  dir: Direction;
  wd: number[];
  nw: { on: boolean; amt: number; unit: 'ayat' | 'pages'; wd: number[] };
  near: { on: boolean; n: number; k: number; by?: 'amt' | 'days'; amt?: number };
  far: { on: boolean; mode: 'grow' | 'fixed'; per: number; amt: number; cap: number };
};
export type CycleUnit = 'ayat' | 'pages' | 'hizb' | 'juz';
export type Cycle = {
  id: string;
  name: string;
  ranges: Segs;
  /** Also what is not recorded as memorized. */
  any: boolean;
  unit: CycleUnit;
  mode: 'days' | 'amount';
  amt: number;
  days: number;
  wd: number[];
  start: number;
  on: boolean;
  /** Repeat what another part of the day already asks for. */
  dup: boolean;
  rep: boolean;
  shares: Segs[];
  /** The first run started part-way: share the whole out again when it repeats. */
  partial: boolean;
  seen: Segs;
  runs: number;
  /** The day its portion was last finished. */
  hit: number;
  end: number;
};
export type Dated = { id: string; a: number; b: number; d: number; done: boolean };

export type HifzState = {
  ranges: Range[];
  rv: Wird;
  cycles: Cycle[];
  sched: Dated[];
  /** Last day each ayah was reviewed; negative: memorized that day, not yet reviewed; 0: never. */
  rd: Int32Array;
  /** Light return: half the review until this day. */
  ease: number;
  /** The day a new passage was last finished. */
  newD: number;
  /** Where progress stood before today's new passage, so today's portion does not shift. */
  pos0: { d: number; p: number; to: number } | null;
  /** What was reviewed on the day `d`, for the dated passages. */
  today: { d: number; s: Segs };
};

export type PlanKind = 'new' | 'near' | 'cyc' | 'date' | 'far';
export type PlanItem = { key: string; k: PlanKind; segs: Segs; w: number; n: number };
/** A cycle or a date whose portion today falls wholly or partly inside another. */
export type PlanNote = { key: string; covered: 'part' | 'all' };
export type DayPlan = { items: PlanItem[]; notes: PlanNote[]; w: number };

export const keptOf = (st: Pick<HifzState, 'ranges'>): Segs => norm(st.ranges.filter((r) => r.st === 'kept').map((r) => [r.a, r.b]));

// ── Direction of memorization ──
const seqs: Partial<Record<Direction, { s: Int32Array; rank: Int32Array }>> = {};
export function seqOf(dir: Direction): { s: Int32Array; rank: Int32Array } {
  const made = seqs[dir];
  if (made) return made;
  const s = new Int32Array(AYAH_COUNT);
  const rank = new Int32Array(AYAH_COUNT);
  let i = 0;
  const put = (a: number, b: number) => {
    for (let g = a; g < b; g++) s[i++] = g;
  };
  if (dir === 'fwd') put(0, AYAH_COUNT);
  if (dir === 'juz') for (let j = 29; j >= 0; j--) put(juzStart(j), juzStart(j + 1));
  if (dir === 'sura') for (let x = 113; x >= 0; x--) put(suraStart(x), suraStart(x + 1));
  s.forEach((g, k) => {
    rank[g] = k;
  });
  return (seqs[dir] = { s, rank });
}

function maskOf(s: Segs): Uint8Array {
  const m = new Uint8Array(AYAH_COUNT);
  for (const [a, b] of s) m.fill(1, a, b + 1);
  return m;
}

// ── Near and far ──
/** A gap wider than one page ends the near window. */
const GAP = 1;
/** Walk back from the progress position, in the direction of memorization. */
export function nearPool(st: HifzState, K: Segs = keptOf(st)): Segs {
  const r = st.rv;
  if (!r.near.on || r.pos === null) return [];
  const kept = maskOf(K);
  const taken = new Uint8Array(AYAH_COUNT);
  const { s, rank } = seqOf(r.dir);
  let w = 0;
  let gap = 0;
  for (let i = rank[r.pos], last = -1; i >= 0; i--) {
    let g = s[i];
    // A sura that spans two juz is not cut at the juz edge.
    if (!kept[g] && last > 0 && kept[last - 1] && !taken[last - 1] && suraOf(last - 1) === suraOf(last)) {
      i = rank[last - 1];
      g = last - 1;
    }
    if (taken[g]) continue;
    last = g;
    if (kept[g]) {
      if (w >= r.near.n - 1e-6) break;
      taken[g] = 1;
      w += weightOf(g);
      gap = 0;
    } else {
      gap += weightOf(g);
      if (gap > GAP) break;
    }
  }
  const out: number[] = [];
  for (let g = 0; g < AYAH_COUNT; g++) if (taken[g]) out.push(g);
  return ofSorted(out);
}

export const isLive = (c: Cycle): boolean => c.on && !c.end;
export const cyclePool = (c: Cycle, K: Segs): Segs => (c.any ? c.ranges : both(c.ranges, K));

/** Everything memorized, less the near window and what an active cycle looks after. */
export function farPool(st: HifzState, K: Segs = keptOf(st)): Segs {
  if (!st.rv.far.on) return [];
  let m = minus(K, nearPool(st, K));
  for (const c of st.cycles) if (isLive(c) && !c.dup) m = minus(m, cyclePool(c, K));
  return m;
}

/** Growing scale: 20 pages for every `per` juz, less in proportion below that. */
export function farAmount(f: Wird['far'], pool: Segs): number {
  const j = juzCount(pool);
  if (!j) return 0;
  // The 0.1 margin keeps a step from being lost to part of a page.
  let a =
    f.mode === 'fixed'
      ? f.amt
      : j + 0.1 >= f.per
        ? Math.floor((j + 0.1) / f.per) * 20
        : Math.max(1, Math.ceil((j / f.per) * 20 - 1e-6));
  if (f.cap) a = Math.min(a, f.cap);
  return a;
}
export const nearAmount = (o: Wird['near'], w: number): number =>
  o.by === 'amt' ? Math.min(o.amt ?? 0, Math.ceil(w - 1e-6)) : Math.ceil(w / o.k - 1e-6);

const easeOf = (st: Pick<HifzState, 'ease'>, d: number): number => (st.ease && st.ease >= d ? 0.5 : 1);

/** Take about `q` pages, whole pages at a time; the smallest key first, then mushaf order. */
export function take(pool: Segs, q: number, key?: Int32Array): Segs {
  const pages = byPage(pool, pageOf).map(([, x]) => {
    let l = Infinity;
    if (key) for (const [a, b] of x) for (let g = a; g <= b; g++) l = Math.min(l, key[g]);
    return { x, w: faces(x), l };
  });
  if (key) pages.sort((a, b) => a.l - b.l);
  const out: Seg[] = [];
  let t = 0;
  for (const o of pages) {
    if (t > 0 && t >= q - 0.25) break;
    out.push(...o.x);
    t += o.w;
  }
  return norm(out);
}

/**
 * Newly memorized and not yet reviewed first, then the longest unreviewed. The
 * portion goes round the whole pool by itself, and daily new passages do not
 * stall it.
 */
function rotate(st: HifzState, pool: Segs, amount: number, d: number): Segs {
  const left: number[] = [];
  const done: number[] = [];
  for (const [a, b] of pool)
    for (let g = a; g <= b; g++) {
      if (Math.abs(st.rd[g]) !== d) left.push(g);
      if (st.rd[g] === d) done.push(g);
    }
  const q = amount - faces(ofSorted(done));
  if (q <= 0.25 || !left.length) return [];
  const key = new Int32Array(AYAH_COUNT);
  st.ranges.forEach((r) => key.fill(r.last, r.a, r.b + 1));
  for (const g of left) if (st.rd[g]) key[g] = st.rd[g] < 0 ? -1 : st.rd[g];
  return take(ofSorted(left), q, key);
}

// ── Cycles ──
type Unit = { s: Segs; w: number };
export function unitsOf(m: Segs, unit: CycleUnit): Unit[] {
  if (unit === 'ayat') {
    const out: Unit[] = [];
    for (const [a, b] of m) for (let g = a; g <= b; g++) out.push({ s: [[g, g]], w: weightOf(g) });
    return out;
  }
  if (unit === 'pages') return byPage(m, pageOf).map(([, s]) => ({ s, w: faces(s) }));
  const n = unit === 'hizb' ? 60 : 30;
  const start = unit === 'hizb' ? hizbStart : juzStart;
  const out: Unit[] = [];
  for (let i = 0; i < n; i++) {
    const s = both(m, [[start(i), start(i + 1) - 1]]);
    if (s.length) out.push({ s, w: faces(s) });
  }
  return out;
}
const join = (list: Unit[]): Segs => norm(list.flatMap((u) => u.s));

/** Share a set out over days: a fixed amount each, or a number of days of even length. */
export function split(m: Segs, c: Pick<Cycle, 'unit' | 'mode' | 'amt' | 'days'>): Segs[] {
  const units = unitsOf(m, c.unit);
  const out: Segs[] = [];
  if (!units.length) return out;
  if (c.mode === 'amount') {
    for (let i = 0; i < units.length; i += c.amt) out.push(join(units.slice(i, i + c.amt)));
    return out;
  }
  const days = Math.min(c.days, units.length);
  const even = units.reduce((t, u) => t + u.w, 0) / days;
  let cur: Unit[] = [];
  let sum = 0;
  units.forEach((u, i) => {
    const left = days - out.length - 1;
    if (cur.length && left > 0 && (sum + u.w / 2 > even * (out.length + 1) || units.length - i <= left)) {
      out.push(join(cur));
      cur = [];
    }
    cur.push(u);
    sum += u.w;
  });
  out.push(join(cur));
  return out;
}

/** What is left of the cycle's current portion. */
export function cycleShare(st: Pick<HifzState, 'ease'>, c: Cycle, d: number, K: Segs): Segs {
  const pool = cyclePool(c, K);
  for (const s of c.shares) {
    const r = both(minus(s, c.seen), pool);
    if (some(r)) return easeOf(st, d) < 1 ? take(r, faces(r) / 2) : r;
  }
  return [];
}
export function cycleLeft(c: Cycle, K: Segs): number {
  const pool = cyclePool(c, K);
  return c.shares.filter((s) => some(both(minus(s, c.seen), pool))).length;
}
const cycleDue = (c: Cycle, d: number): boolean => isLive(c) && d >= c.start && c.wd.includes(weekday(d));

/** The day it would finish if no day is missed from `t` on. Absence delays it; nothing piles up. */
export function cycleEnd(st: Pick<HifzState, 'ranges'>, c: Cycle, t: number): number | null {
  let n = cycleLeft(c, keptOf(st));
  let d = Math.max(t, c.start);
  if (!n || !c.wd.length) return null;
  if (c.hit === d) d++;
  for (; ; d++) if (c.wd.includes(weekday(d)) && !--n) return d;
}

// ── New ──
/** The next passage to memorize: the one in hand, or what follows the position. */
export function newSegment(st: HifzState, K: Segs = keptOf(st)): Seg | null {
  const inHand = st.ranges.filter((r) => r.st === 'learn').sort((a, b) => b.last - a.last)[0];
  if (inHand) return [inHand.a, inHand.b];
  const r = st.rv;
  const { s, rank } = seqOf(r.dir);
  const kept = maskOf(K);
  let i = r.pos === null ? 0 : rank[r.pos] + 1;
  while (i < AYAH_COUNT && kept[s[i]]) i++;
  if (i >= AYAH_COUNT) {
    i = s.findIndex((g) => !kept[g]);
    if (i < 0) return null;
  }
  const a = s[i];
  const last =
    r.nw.unit === 'pages'
      ? pageStart(Math.min(603, pageOf(a) + r.nw.amt - 1) + 1) - 1
      : Math.min(suraStart(suraOf(a) + 1) - 1, a + r.nw.amt - 1);
  let b = a;
  while (b < last && !kept[b + 1] && rank[b + 1] === rank[b] + 1) b++;
  return [a, b];
}

/** The portion does not shift when today's new passage is recorded: pools as the day began. */
function asDayBegan(st: HifzState, d: number, K: Segs): [HifzState, Segs] {
  const z = st.pos0;
  if (!z || z.d !== d || z.to !== st.rv.pos) return [st, K];
  const { s, rank } = seqOf(st.rv.dir);
  const added: number[] = [];
  for (let i = rank[z.p] + 1; i <= rank[z.to]; i++) added.push(s[i]);
  return [{ ...st, rv: { ...st.rv, pos: z.p } }, minus(K, ofSorted(added.sort((a, b) => a - b)))];
}

/** Today's portion. `skip` holds the keys the student put off for this day only. */
export function dayPlan(st: HifzState, d: number, skip: readonly string[] = []): DayPlan {
  const K = keptOf(st);
  const r = st.rv;
  const items: PlanItem[] = [];
  const notes: PlanNote[] = [];
  const on = r.wd.includes(weekday(d));
  const ease = easeOf(st, d);
  let given: Segs = [];
  const add = (key: string, k: PlanKind, segs: Segs) => {
    if (!some(segs)) return;
    if (!skip.includes(key)) items.push({ key, k, segs, w: faces(segs), n: size(segs) });
    given = union(given, segs);
  };
  const note = (key: string, whole: Segs, rest: Segs) => {
    if (some(whole) && size(rest) < size(whole)) notes.push({ key, covered: some(rest) ? 'part' : 'all' });
  };

  if (r.nw.on && r.nw.wd.includes(weekday(d)) && st.newD !== d && !skip.includes('new')) {
    const s = newSegment(st, K);
    if (s) items.push({ key: 'new', k: 'new', segs: [s], w: faces([s]), n: s[1] - s[0] + 1 });
  }
  if (on && r.near.on) {
    const pool = nearPool(...asDayBegan(st, d, K));
    add('near', 'near', rotate(st, pool, nearAmount(r.near, faces(pool)) * ease, d));
  }
  for (const c of st.cycles) {
    if (!cycleDue(c, d) || c.hit === d) continue;
    const m = cycleShare(st, c, d, K);
    const rest = c.dup ? m : minus(m, given);
    note(`c:${c.id}`, m, rest);
    add(`c:${c.id}`, 'cyc', rest);
  }
  for (const x of st.sched) {
    if (x.done || x.d > d) continue;
    const m: Segs = [[x.a, x.b]];
    const rest = minus(m, given);
    note(`d:${x.id}`, m, rest);
    add(`d:${x.id}`, 'date', rest);
  }
  if (on && r.far.on) {
    const pool = farPool(...asDayBegan(st, d, K));
    add('far', 'far', minus(rotate(st, pool, farAmount(r.far, pool) * ease, d), given));
  }
  return { items, notes, w: items.reduce((t, x) => t + x.w, 0) };
}

/**
 * Count a review (changes `st`). One review counts for every cycle and date it
 * covers; a cycle allowed to repeat counts only what was started from it.
 */
export function credit(
  st: Pick<HifzState, 'rd' | 'cycles' | 'sched' | 'today' | 'ease'>,
  d: number,
  segs: Segs,
  src: string,
  K: Segs,
): void {
  for (const [a, b] of segs) st.rd.fill(d, a, b + 1);
  for (const c of st.cycles) {
    if (!isLive(c) || (c.dup && src !== `c:${c.id}`)) continue;
    const pool = cyclePool(c, K);
    const mine = both(pool, segs);
    if (!some(mine)) continue;
    const was = cycleShare(st, c, d, K);
    c.seen = union(c.seen, mine);
    if (some(was) && !some(minus(was, segs))) c.hit = d;
    if (cycleLeft(c, K)) continue;
    c.runs++;
    c.hit = d;
    if (!c.rep) {
      c.end = d;
      continue;
    }
    c.seen = [];
    if (c.partial) {
      c.partial = false;
      c.shares = split(pool, c);
    }
  }
  if (st.today.d !== d) st.today = { d, s: [] };
  st.today.s = union(st.today.s, segs);
  for (const x of st.sched) if (!x.done && x.d <= d && !some(minus([[x.a, x.b]], st.today.s))) x.done = true;
}

export const cloneState = <T extends HifzState>(st: T): T => ({
  ...st,
  ranges: st.ranges.slice(),
  cycles: st.cycles.map((c) => ({ ...c })),
  sched: st.sched.map((x) => ({ ...x })),
  rd: st.rd.slice(),
});

/** The portions of `n` days from `d0` on, if every one of them is done. */
export function project(st: HifzState, d0: number, n: number): (DayPlan & { d: number })[] {
  const s = cloneState(st);
  const out: (DayPlan & { d: number })[] = [];
  for (let d = d0; d < d0 + n; d++) {
    const p = dayPlan(s, d);
    out.push({ d, ...p });
    for (const x of p.items) {
      if (x.k !== 'new') {
        credit(s, d, x.segs, x.key, keptOf(s));
        continue;
      }
      const [a, b] = x.segs[0];
      s.ranges = s.ranges.filter((r) => r.st !== 'learn' || r.b < a || r.a > b);
      s.ranges.push({ a, b, st: 'kept', str: 0.4, last: d });
      s.rv = { ...s.rv, pos: b };
      s.newD = d;
      s.rd.fill(-d, a, b + 1);
    }
  }
  return out;
}
