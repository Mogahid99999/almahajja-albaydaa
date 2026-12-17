/**
 * Review cycles and «سرد المحفوظ» (prototype: f.js cycE/cycP/cycV). A cycle is
 * one document; editing it keeps what was done by writing that down as already
 * seen and sharing out only what is left.
 */
import { newId, type CycleDoc } from '../engine/events';
import { cycleEnd, cycleLeft, cyclePool, farPool, isLive, keptOf, split, unitsOf, type Cycle, type CycleUnit, type HifzState } from '../engine/plan';
import { weekday } from '../engine/quran';
import { both, faces, juzCount, minus, norm, some, type Segs } from '../engine/segs';
import { multiSegs, noMulti, type Multi } from './picker';
import { allKept, anyKept, cycleDates, moveShare, UNITS } from './wird';
import { ar, dayDate, EVERY_DAY, nDaysNom, nFaces, passages, weekdaysText, when } from './words';

export type Draft = {
  id: string;
  sard: boolean;
  name: string;
  sc: 'all' | 'far' | 'pick';
  ow: Multi;
  unit: CycleUnit;
  mode: 'days' | 'amount';
  amt: number;
  days: number;
  wd: number[];
  start: number;
  rep: boolean;
  dup: boolean;
  how: 'review' | 'test';
  /** Done so far in the run being edited. */
  seen: Segs;
  /** Whole portions already finished, kept as they are. */
  past: Segs[];
  runs: number;
  /** Moved by hand, for these settings only. */
  moved: { sig: string; shares: Segs[] } | null;
};
export const FIRST_AMOUNT: Record<CycleUnit, number> = { ayat: 20, pages: 5, hizb: 1, juz: 1 };

export function newDraft(st: HifzState, today: number, sard: boolean): Draft {
  const base: Draft = {
    id: '', sard, name: '', sc: anyKept(st) ? 'all' : 'pick', ow: noMulti(), unit: 'pages', mode: 'days', amt: 5, days: allKept(st) ? 30 : 10,
    wd: EVERY_DAY, start: today, rep: true, dup: false, how: 'review', seen: [], past: [], runs: 0, moved: null,
  };
  if (!sard) return base;
  const whole = juzCount(keptOf(st)) >= 2;
  return { ...base, how: 'test', unit: whole ? 'juz' : 'pages', mode: 'amount', amt: whole ? 1 : 5, wd: [5], dup: true };
}
const isDone = (c: Cycle, pool: Segs) => (s: Segs) => !some(both(minus(s, c.seen), pool));
export function editDraft(st: HifzState, c: Cycle, doc: CycleDoc, today: number): Draft {
  const keep = some(c.seen) && !c.end;
  const past = keep ? c.shares.filter(isDone(c, cyclePool(c, keptOf(st)))) : [];
  return {
    id: c.id, sard: !!doc.sard, name: c.name, sc: 'pick', ow: noMulti(c.ranges.map((r): [number, number] => [...r])), unit: c.unit, mode: c.mode, amt: c.amt,
    days: keep && c.mode === 'days' ? Math.max(1, cycleLeft(c, keptOf(st))) : c.days,
    // Done for today already: what is left begins on another day.
    wd: c.wd, start: Math.max(c.start, c.hit === today ? today + 1 : today), rep: c.rep, dup: c.dup, how: doc.how ?? 'review',
    seen: keep ? c.seen : [], past, runs: (doc.runs ?? 0) + c.runs, moved: null,
  };
}

export function draftRanges(st: HifzState, d: Draft): Segs {
  const K = keptOf(st);
  if (d.sc === 'all') return K;
  if (d.sc === 'far') return farPool({ ...st, rv: { ...st.rv, far: { ...st.rv.far, on: true } }, cycles: [] }, K);
  return multiSegs(d.ow);
}
const pool = (st: HifzState, d: Draft) => minus(draftRanges(st, d), d.seen);
const signOf = (left: Segs, d: Draft) => JSON.stringify([left, d.unit, d.mode, d.mode === 'days' ? d.days : d.amt]);
/** The portions still to come, as moved by the student if nothing else changed since. */
export function draftShares(st: HifzState, d: Draft): Segs[] {
  const left = pool(st, d);
  return d.moved?.sig === signOf(left, d) ? d.moved.shares : split(left, d);
}
export const draftUnits = (st: HifzState, d: Draft): number => unitsOf(pool(st, d), d.unit).length;
export function move(st: HifzState, d: Draft, i: number, dir: -1 | 1): Draft {
  const shares = moveShare(draftShares(st, d), i, dir, (s) => unitsOf(s, d.unit).map((u) => u.s), (u) => norm(u.flat()));
  return { ...d, moved: { sig: signOf(pool(st, d), d), shares } };
}
export function draftDates(d: Draft, n: number, today: number): number[] {
  const out: number[] = [];
  if (d.wd.length) for (let x = Math.max(today, d.start); out.length < n; x++) if (d.wd.includes(weekday(x))) out.push(x);
  return out;
}
export function autoName(st: HifzState, d: Draft): string {
  const p = d.sc === 'pick' ? draftRanges(st, d) : [];
  if (d.sard) return `سرد ${some(p) ? passages(p) : 'المحفوظ'}`;
  if (d.sc === 'all') return 'مراجعة محفوظي';
  if (d.sc === 'far') return 'مراجعة البعيد';
  return some(p) ? `مراجعة ${passages(p)}` : 'دورة مراجعة';
}
/** «٥ أوجه», «من ٤ إلى ٦ أوجه» */
export function sizesText(shares: readonly Segs[]): string {
  const w = shares.map(faces);
  const lo = Math.round(Math.min(...w));
  const hi = Math.max(...w);
  return lo === Math.round(hi) ? nFaces(hi) : `من ${ar(Math.max(1, lo))} إلى ${nFaces(hi)}`;
}
export function docOf(st: HifzState, d: Draft): CycleDoc {
  const ranges = draftRanges(st, d);
  const shares = [...d.past, ...draftShares(st, d)];
  return {
    name: d.name.trim() || autoName(st, d), ranges, any: some(minus(ranges, keptOf(st))), unit: d.unit, mode: d.mode, amt: d.amt,
    days: d.mode === 'days' ? shares.length : d.days, wd: d.wd, start: d.start, dup: d.dup, rep: d.rep, shares, seen: d.seen,
    partial: some(d.seen), from: newId(), off: [], ...(d.sard ? { sard: true, how: d.how } : {}), ...(d.runs ? { runs: d.runs } : {}),
  };
}
/** From the beginning, as it was shared out. `runs`: finished since the document was written. */
export function restart(st: HifzState, doc: CycleDoc, runs: number, today: number): CycleDoc {
  const all = doc.any ? doc.ranges : both(doc.ranges, keptOf(st));
  return { ...doc, seen: [], partial: false, shares: doc.partial ? split(all, doc) : doc.shares, start: today, from: newId(), off: [], runs: (doc.runs ?? 0) + runs };
}
export const pause = (doc: CycleDoc): CycleDoc => ({ ...doc, off: [...doc.off, [newId(), null]] });
export const resume = (doc: CycleDoc): CycleDoc => ({ ...doc, off: doc.off.map(([a, b]) => [a, b ?? newId()]) });

// ── In words ──
export function cycleCount(st: HifzState, c: Cycle): [done: number, all: number] {
  const all = c.shares.length;
  return [all - cycleLeft(c, keptOf(st)), all];
}
export function cycleState(st: HifzState, c: Cycle, today: number): string {
  if (c.end) return `اكتملت ${when(c.end, today)}`;
  if (!c.on) return 'موقوفة مؤقتًا';
  if (today < c.start) return `تبدأ ${when(c.start, today)}`;
  const e = cycleEnd(st, c, today);
  return e === null ? 'لا محفوظ متبقيًا فيها' : `تكتمل ${e - today < 7 ? when(e, today) : `نحو ${dayDate(e)}`}`;
}
export const cycleLine = (c: Cycle, sard: boolean): string =>
  `${c.mode === 'days' ? nDaysNom(c.days) : UNITS[c.unit].count(c.amt) + (sard ? ' في كل مرة' : ' في اليوم')} · ${weekdaysText(c.wd)}`;
/** Each portion with the day it falls on; null: done, 0: paused. */
export function cycleRows(st: HifzState, c: Cycle, today: number): { s: Segs; d: number | null }[] {
  const done = isDone(c, cyclePool(c, keptOf(st)));
  const days = cycleDates(c, today, c.shares.length);
  let i = 0;
  return c.shares.map((s) => ({ s, d: done(s) ? null : isLive(c) ? (days[i++] ?? 0) : 0 }));
}
