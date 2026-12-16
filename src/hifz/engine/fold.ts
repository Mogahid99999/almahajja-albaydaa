/**
 * State = one pass over the events in the order they happened. The same events
 * give the same state on every phone, however they arrived. The rules of what a
 * session changes are the prototype's saveS().
 */
import { inOrder, type CycleDoc, type HifzEvent, type HifzSetup } from './events';
import { credit, keptOf, seqOf, type Cycle, type HifzState, type Range, type Wird } from './plan';
import { AYAH_COUNT } from './quran';
import { both, has, minus, some, union, type Segs } from './segs';

export const DEFAULT_WIRD: Wird = {
  pos: null,
  dir: 'juz',
  wd: [0, 1, 2, 3, 4, 5, 6],
  nw: { on: false, amt: 5, unit: 'ayat', wd: [0, 1, 2, 3, 4, 5, 6] },
  near: { on: false, n: 20, k: 4 },
  far: { on: false, mode: 'grow', per: 5, amt: 10, cap: 0 },
};

export type Folded = HifzState & {
  /** Once memorized, then removed: memorizing it again is not new (comparison, challenges). */
  gone: Segs;
};

export function emptyState(): Folded {
  return {
    ranges: [],
    rv: DEFAULT_WIRD,
    cycles: [],
    sched: [],
    rd: new Int32Array(AYAH_COUNT),
    ease: 0,
    newD: 0,
    pos0: null,
    today: { d: 0, s: [] },
    gone: [],
  };
}

/**
 * The state while events are being applied: strength and last day per ayah, as
 * years of reviews would cut ranges into thousands of pieces.
 */
export type Running = Omit<Folded, 'ranges'> & {
  kept: Segs;
  /** Per ayah; 0 where not memorized. */
  str: Float64Array;
  last: Int32Array;
  learn: Range[];
};
export function running(st: Folded): Running {
  const { ranges, ...rest } = st;
  const str = new Float64Array(AYAH_COUNT);
  const last = new Int32Array(AYAH_COUNT);
  for (const r of ranges)
    if (r.st === 'kept') {
      str.fill(r.str, r.a, r.b + 1);
      last.fill(r.last, r.a, r.b + 1);
    }
  return { ...rest, kept: keptOf(st), str, last, learn: ranges.filter((r) => r.st === 'learn') };
}
export function settled(s: Running): Folded {
  const { kept, str, last, learn, ...rest } = s;
  const ranges: Range[] = [];
  for (const [a, b] of kept)
    for (let g = a; g <= b; g++) {
      const r = ranges[ranges.length - 1];
      if (g > a && r.str === str[g] && r.last === last[g]) r.b = g;
      else ranges.push({ a: g, b: g, st: 'kept', str: str[g], last: last[g] });
    }
  return { ...rest, ranges: [...ranges, ...learn] };
}

/** Take a–b out of everything: nothing is counted twice. */
function clear(st: Running, a: number, b: number): void {
  st.kept = minus(st.kept, [[a, b]]);
  st.str.fill(0, a, b + 1);
  if (!st.learn.some((r) => r.a <= b && r.b >= a)) return;
  const out: Range[] = [];
  for (const r of st.learn) {
    if (r.b < a || r.a > b) {
      out.push(r);
      continue;
    }
    if (r.a < a) out.push({ ...r, b: a - 1 });
    if (r.b > b) out.push({ ...r, a: b + 1 });
  }
  st.learn = out;
}
function addKept(st: Running, m: Segs, str: number, day: number): void {
  for (const [a, b] of minus(m, st.kept)) {
    clear(st, a, b);
    st.str.fill(str, a, b + 1);
    st.last.fill(day, a, b + 1);
  }
  st.kept = union(st.kept, m);
}
/** The estimate of strength moves a little with the student's own rating, and the date is renewed. */
function touch(st: Running, a: number, b: number, self: number, day: number): void {
  const by = self === 1 ? -0.12 : self === 2 ? 0.03 : self === 3 ? 0.1 : 0;
  for (let g = a; g <= b; g++)
    if (st.str[g] > 0) {
      st.str[g] = Math.min(0.97, Math.max(0.2, st.str[g] + by));
      st.last[g] = day;
    }
}

const NEW_STRENGTH = { 0: 0.4, 1: 0.3, 2: 0.45, 3: 0.6 } as const;
/** «كيف تجد حفظه؟» for what was memorized before: needs review · middling · firm. */
const PRIOR_STRENGTH = { 0: 0.6, 1: 0.4, 2: 0.6, 3: 0.85 } as const;

/** Progress follows a new passage when it is the next one, or was started from the portion. */
function advance(st: Running, before: Segs, a: number, b: number, src: string, day: number): void {
  const p0 = st.rv.pos;
  const { s, rank } = seqOf(st.rv.dir);
  let next: boolean;
  if (p0 === null) {
    next = true; // no earlier place, so this is the place
  } else {
    const K = st.kept;
    let i = rank[p0] + 1;
    while (i < rank[a] && has(K, s[i])) i++;
    next = i === rank[a] && rank[b] > rank[p0];
  }
  if (!next && src !== 'new') return;
  if (p0 !== null) {
    const z = st.pos0;
    st.pos0 = { d: day, p: z && z.d === day && z.to === p0 ? z.p : p0, to: b };
  }
  st.rv = { ...st.rv, pos: b };
  // First place ever, while other passages are already memorized: the day's new
  // portion still stands.
  if (p0 !== null || src === 'new' || !some(minus(before, [[a, b]]))) st.newD = day;
}

const paused = (c: CycleDoc, id: string): boolean => c.off.some(([from, to]) => id > from && (to === null || id < to));

export function applyEvent(st: Running, e: HifzEvent): void {
  const day = e.day;
  const self = e.self ?? 0;
  const src = e.src ?? '';
  if (e.kind === 'quiz' || e.kind === 'random') return;
  if (e.kind === 'remove') {
    const rm = e.rm ?? [];
    st.gone = union(st.gone, both(rm, st.kept));
    for (const [a, b] of rm) clear(st, a, b);
    if (st.rv.pos !== null && has(rm, st.rv.pos)) st.rv = { ...st.rv, pos: null };
    return;
  }
  if (e.kind === 'prior') {
    addKept(st, e.nw ?? [], PRIOR_STRENGTH[self], day);
    return;
  }
  const isNew = e.kind === 'new' || (e.kind === 'external' && src === 'new');
  if (e.pr?.length) {
    for (const [a, b] of e.pr) {
      clear(st, a, b);
      st.learn.push({ a, b, st: 'learn', str: 0.2, last: day });
    }
    if (src === 'new') st.newD = day;
    if (isNew) return;
  }
  const passage = union(e.nw ?? [], e.ks ?? []);
  if (!passage.length) return;
  if (isNew || e.nw?.length) {
    const before = st.kept;
    addKept(st, passage, NEW_STRENGTH[self], day);
    for (const [a, b] of passage) {
      touch(st, a, b, 0, day);
      st.rd.fill(-day, a, b + 1);
    }
    if (isNew) advance(st, before, passage[0][0], passage[passage.length - 1][1], src, day);
  } else {
    for (const [a, b] of passage) touch(st, a, b, self, day);
  }
  if (!isNew) credit(st, day, passage, src, st.kept);
}

function cycleFrom(id: string, c: CycleDoc): Cycle {
  const { name, ranges, any, unit, mode, amt, days, wd, start, dup, rep, shares, partial, seen } = c;
  return { id, name, ranges, any, unit, mode, amt, days, wd, start, dup, rep, shares, partial, seen, on: true, runs: 0, hit: 0, end: 0 };
}

/** Work the state out. `events` may be in any order, with deleted ones among them. */
export function fold(events: readonly HifzEvent[], setup: HifzSetup): Folded {
  const st = running(emptyState());
  const w = setup.wird;
  if (w) st.rv = { ...w, pos: null };
  st.ease = setup.ease;
  // Cycles and dates join at the moment they were made: what came before does not count for them.
  const joins: { from: string; add: () => void }[] = [
    ...(w ? [{ from: w.posFrom, add: () => void (st.rv = { ...st.rv, pos: w.pos }) }] : []),
    ...Object.entries(setup.cycles).map(([id, c]) => ({ from: c.from, add: () => void st.cycles.push(cycleFrom(id, c)) })),
    ...Object.entries(setup.dates).map(([id, x]) => ({
      from: x.from,
      add: () => void st.sched.push({ id, a: x.a, b: x.b, d: x.d, done: false }),
    })),
  ].sort((x, y) => (x.from < y.from ? -1 : x.from > y.from ? 1 : 0));
  let j = 0;
  for (const e of events.filter((x) => !x.deleted).sort(inOrder)) {
    while (j < joins.length && joins[j].from < e.id) joins[j++].add();
    for (const c of st.cycles) c.on = !paused(setup.cycles[c.id], e.id);
    applyEvent(st, e);
  }
  while (j < joins.length) joins[j++].add();
  for (const c of st.cycles) c.on = !setup.cycles[c.id].off.some(([, to]) => to === null);
  return settled(st);
}

/** The event a finished session becomes: what was new in it and what was already memorized. */
export function sessionEvent(
  st: HifzState,
  x: { id: string; day: number; kind: 'new' | 'review' | 'test' | 'external'; a: number; b: number; status?: 'kept' | 'learn' },
): HifzEvent {
  const whole: Segs = [[x.a, x.b]];
  const base = { id: x.id, day: x.day, kind: x.kind, edited_at: 0 };
  if (x.status === 'learn') return { ...base, pr: whole };
  if (x.kind !== 'new' && x.status !== 'kept') return { ...base, ks: whole };
  const K = keptOf(st);
  return { ...base, nw: minus(whole, K), ks: both(whole, K) };
}
