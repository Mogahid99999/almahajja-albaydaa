/**
 * Numbers about the events: goals, the map's levels, and what the comparison
 * and the challenges count (prototype: core.js and f-soc.js). The server works
 * the comparison out by the same rules (TRD 9).
 */
import type { HifzEvent } from './events';
import { keptOf, type HifzState, type Range } from './plan';
import { juzStart, pageOf, pageStart, suraStart, weekday } from './quran';
import { both, faces, minus, size, some, union, type Seg, type Segs } from './segs';

const EVERY = 1e9;
const live = (E: readonly HifzEvent[]) => E.filter((e) => !e.deleted);
/** The student did something about memorization that day; opening a session is not enough, and neither is an exam. */
const active = (e: HifzEvent): boolean =>
  (e.kind === 'quiz' && !e.exam) || e.kind === 'random' || some(e.nw ?? []) || some(e.ks ?? []) || some(e.pr ?? []);
/** Adding what was memorized before, or removing, is bookkeeping and not a day's work. */
const work = (E: readonly HifzEvent[]) => live(E).filter((e) => e.kind !== 'prior' && e.kind !== 'remove');

export const activeDays = (E: readonly HifzEvent[]): Set<number> => new Set(work(E).filter(active).map((e) => e.day));

// ── New, reviewed, regular ──
/** New pages: an ayah counts once in a lifetime, also after being removed and memorized again. */
export function newFaces(E: readonly HifzEvent[], from: number, to: number): number {
  const order = live(E).sort((x, y) => x.day - y.day || (x.id < y.id ? -1 : 1));
  let seen: Segs = [];
  let t = 0;
  for (const e of order) {
    const add = e.nw ?? [];
    if (e.kind !== 'prior' && e.day >= from && e.day <= to) t += faces(minus(add, seen));
    seen = union(seen, union(add, e.kind === 'remove' ? (e.rm ?? []) : []));
  }
  return t;
}
/** Reviewed pages: an ayah once a day, and not on the day it was memorized. */
export function reviewFaces(E: readonly HifzEvent[], from: number, to: number): number {
  const days = new Map<number, { ks: Segs; nw: Segs }>();
  for (const e of work(E)) {
    if (e.day < from || e.day > to) continue;
    const d = days.get(e.day) ?? { ks: [], nw: [] };
    days.set(e.day, { ks: union(d.ks, e.ks ?? []), nw: union(d.nw, e.nw ?? []) });
  }
  let t = 0;
  for (const d of days.values()) t += faces(minus(d.ks, d.nw));
  return t;
}
/** The days of the week the student's own plan asks for something. */
export function planWeekdays(st: Pick<HifzState, 'rv' | 'cycles'>, chosen: readonly number[] = []): number[] {
  const r = st.rv;
  const L = new Set([
    ...(r.nw.on ? r.nw.wd : []),
    ...(r.near.on || r.far.on ? r.wd : []),
    ...st.cycles.filter((c) => c.on && !c.end).flatMap((c) => c.wd),
  ]);
  return (L.size ? [...L] : [...chosen]).sort();
}
export type WeekdayHistory = readonly { d: number; L: readonly number[] }[];
/** A change of days holds from its own day on, and leaves the past alone. */
export function weekdaysAt(H: WeekdayHistory, d: number): readonly number[] {
  let L: readonly number[] = H.length ? H[0].L : [];
  for (const h of H) if (h.d <= d) L = h.L;
  return L;
}
/** Days kept, of the plan's days. A day not over yet is not counted as missed. */
export function regularity(E: readonly HifzEvent[], from: number, to: number, H: WeekdayHistory, today: number) {
  const A = activeDays(E);
  let met = 0;
  let due = 0;
  for (let d = from; d <= Math.min(to, today); d++) {
    if (!weekdaysAt(H, d).includes(weekday(d))) continue;
    if (A.has(d)) {
      met++;
      due++;
    } else if (d < today) due++;
  }
  return { met, due, act: [...A].filter((d) => d >= from && d <= to).length };
}

// ── Targets: what a challenge, and a goal shared with a companion, count ──
export type TargetKind =
  /** Memorized, gone over: so many pages, or one passage. */
  | 'new' | 'review'
  /** Days on which something was done. */
  | 'days'
  /** Sessions of each; exams finished (a challenge only). */
  | 'memo' | 'revs' | 'exams'
  /** Recited to the companion live (a shared goal only, counted by the server). */
  | 'pair';
export type Target = { m: TargetKind; /** How many; not read when there is a passage. */ n: number; seg?: Seg };
/** `to` included. `wd`: the only weekdays counted for «days»; null: any. */
export type Challenge = { t: Target; from: number; to: number; wd: number[] | null };

export const targetMax = (t: Target): number => (t.seg && (t.m === 'new' || t.m === 'review') ? faces([t.seg]) : t.n);
/** How much of it was done from a day to another. The server counts a shared goal by the same rules (hifz_span_of). */
export function targetNow(E: readonly HifzEvent[], t: Target, from: number, to: number, wd: readonly number[] | null = null): number {
  const inside = () => work(E).filter((e) => e.day >= from && e.day <= to);
  if (t.seg && (t.m === 'new' || t.m === 'review'))
    return faces(both(inside().reduce<Segs>((L, e) => union(L, union(e.nw ?? [], t.m === 'review' ? (e.ks ?? []) : [])), []), [t.seg]));
  if (t.m === 'pair') return 0; // recited together: only the server counts them
  if (t.m === 'new') return newFaces(E, from, to);
  if (t.m === 'review') return reviewFaces(E, from, to);
  if (t.m === 'days') return [...new Set(inside().filter(active).map((e) => e.day))].filter((d) => !wd || wd.includes(weekday(d))).length;
  return inside().filter(t.m === 'memo' ? isNew : t.m === 'revs' ? isReview : (e) => !!e.exam && e.exam.q.length > 0).length;
}
export const challengeNow = (E: readonly HifzEvent[], c: Challenge, today: number): number => Math.min(targetNow(E, c.t, c.from, Math.min(c.to, today), c.wd), targetMax(c.t));
export const isReview = (e: HifzEvent): boolean =>
  e.kind === 'review' || e.kind === 'test' || (e.kind === 'external' && e.src !== 'new');
export const isNew = (e: HifzEvent): boolean => e.kind === 'new' || (e.kind === 'external' && e.src === 'new');

// ── Goals ──
export type Goal = {
  per: 'day' | 'week' | 'month' | 'date' | 'open';
  m: 'ayat' | 'pages' | 'suras' | 'juz' | 'memo' | 'review' | 'range';
  k: number;
  a: number;
  b: number;
  on: boolean;
  from: number;
  end: number;
};
/** The week starts on Saturday, as elsewhere in the app. */
export const weekStart = (d: number): number => d - ((weekday(d) + 1) % 7);
export function goalFrom(g: Pick<Goal, 'per' | 'from'>, today: number): number {
  if (g.per === 'day') return today;
  if (g.per === 'week') return weekStart(today);
  if (g.per === 'month') return today - new Date(today * 864e5).getUTCDate() + 1;
  return g.from;
}
export const goalMax = (g: Goal): number => (g.m === 'range' ? g.b - g.a + 1 : g.k);
export function goalNow(E: readonly HifzEvent[], st: Pick<HifzState, 'ranges'>, g: Goal, today: number): number {
  const L = work(E).filter((e) => e.day >= goalFrom(g, today));
  if (g.m === 'ayat') return L.reduce((n, e) => n + size(e.nw ?? []), 0);
  if (g.m === 'memo') return L.filter(isNew).length;
  if (g.m === 'review') return L.filter(isReview).length;
  if (g.m === 'pages') {
    const p = new Set<number>();
    for (const e of L)
      for (const [a, b] of [...(e.nw ?? []), ...(e.ks ?? []), ...(e.pr ?? [])])
        for (let i = pageOf(a); i <= pageOf(b); i++) p.add(i);
    return p.size;
  }
  if (g.m === 'range') return size(both(keptOf(st), [[g.a, g.b]]));
  return totals(st)[g.m];
}

// ── The map ──
/** Whole units memorized. */
export function totals(st: Pick<HifzState, 'ranges'>) {
  const K = keptOf(st);
  const whole = (n: number, start: (i: number) => number) => {
    let t = 0;
    for (let i = 0, k = 0; i < n; i++) {
      while (k < K.length && K[k][1] < start(i + 1) - 1) k++;
      if (k < K.length && K[k][0] <= start(i)) t++;
    }
    return t;
  };
  return { kept: size(K), pages: whole(604, pageStart), suras: whole(114, suraStart), juz: whole(30, juzStart) };
}
/** 0 not recorded · 1 being memorized · 2 needs review · 3 middling · 4 firm. An estimate from the student's own ratings. */
export type Level = 0 | 1 | 2 | 3 | 4;
export function levelOf(st: Pick<HifzState, 'ranges'>, a: number, b: number): Level {
  let k = 0;
  let l = 0;
  let v = 0;
  const K = keptOf(st);
  const inside = (r: Range): Segs => (r.a <= b && r.b >= a ? [[Math.max(a, r.a), Math.min(b, r.b)]] : []);
  for (const r of st.ranges) {
    if (r.st === 'kept') {
      const n = size(inside(r));
      k += n;
      v += n * r.str;
    } else l += size(minus(inside(r), K));
  }
  const n = b - a + 1;
  if (k / n < 0.5) return k + l > 0 ? 1 : 0;
  const s = v / k;
  return s < 0.5 ? 2 : s < 0.75 ? 3 : 4;
}
/** The day the oldest part of a passage was last gone over. */
export const lastSeen = (st: Pick<HifzState, 'ranges'>, a: number, b: number): number | null => {
  const l = st.ranges.filter((r) => r.a <= b && r.b >= a).reduce((m, r) => Math.min(m, r.last), EVERY);
  return l === EVERY ? null : l;
};
