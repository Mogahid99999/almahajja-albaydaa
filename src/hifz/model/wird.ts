/**
 * Ready-made daily portions and what the settings screen changes (prototype:
 * f.js «القوالب» and the ward actions). Suggested amounts, not a rule.
 */
import { dayPlan, farAmount, farPool, keptOf, nearAmount, nearPool, seqOf, type Cycle, type CycleUnit, type HifzState, type Wird } from '../engine/plan';
import { AYAH_COUNT, weekday } from '../engine/quran';
import { faces, has, size, some, type Segs } from '../engine/segs';
import { cnt, nAyat, nFaces } from './words';

export type Level = 'lo' | 'mid' | 'hi';
export type Mode = 'both' | 'rev' | 'new';
export const LEVEL_NAMES: Record<Level, string> = { lo: 'خفيف', mid: 'المعتاد', hi: 'أكثر' };
export const MODE_NAMES: Record<Mode, string> = { both: 'أحفظ وأراجع', rev: 'أراجع فقط', new: 'أحفظ فقط' };
/** `whole`: for a student who memorized the whole mushaf. */
const LEVELS: Record<Level, { nw: number; unit: 'ayat' | 'pages'; window: number; near: number; far: number; whole: number }> = {
  lo: { nw: 5, unit: 'ayat', window: 10, near: 3, far: 5, whole: 10 },
  mid: { nw: 1, unit: 'pages', window: 20, near: 5, far: 10, whole: 20 },
  hi: { nw: 2, unit: 'pages', window: 40, near: 10, far: 20, whole: 40 },
};
export const DIRECTION_NAMES = {
  juz: 'من جزء عمّ صعودًا، وكل جزء بترتيبه',
  sura: 'من سورة الناس صعودًا، سورة سورة',
  fwd: 'من البقرة إلى الناس',
} as const;

export const wirdOn = (r: Wird): boolean => r.nw.on || r.near.on || r.far.on;
export const allKept = (st: Pick<HifzState, 'ranges'>): boolean => size(keptOf(st)) === AYAH_COUNT;
export const anyKept = (st: Pick<HifzState, 'ranges'>): boolean => st.ranges.some((r) => r.st === 'kept');
export const hasWard = (st: HifzState, today: number): boolean =>
  wirdOn(st.rv) || st.cycles.some((c) => (c.on && !c.end) || c.end === today) || st.sched.some((x) => !x.done && x.d <= today);

export const nearSet = (o: Wird['near']): number => (o.by === 'amt' ? (o.amt ?? 1) : Math.ceil(o.n / o.k));
export const nearDays = (o: Wird['near']): number => (o.by === 'amt' ? Math.ceil(o.n / (o.amt || 1)) : o.k);
/** Never more than what there is. */
export const farNow = (f: Wird['far'], pool: Segs): number => Math.min(farAmount(f, pool), Math.ceil(faces(pool) - 1e-6));
export const nearNow = (o: Wird['near'], pool: Segs): number => Math.max(1, nearAmount(o, faces(pool)));
export function poolsWith(st: HifzState, rv: Wird): { near: Segs; far: Segs } {
  const s = { ...st, rv };
  const K = keptOf(st);
  return { near: nearPool(s, K), far: farPool(s, K) };
}

/** The furthest memorized ayah in the direction of memorization. */
export function inferPosition(st: Pick<HifzState, 'ranges'>, dir: Wird['dir']): number | null {
  const K = keptOf(st);
  const { s } = seqOf(dir);
  for (let i = AYAH_COUNT - 1; i >= 0; i--) if (has(K, s[i])) return s[i];
  return null;
}
export const modeOf = (r: Wird): Mode => (r.nw.on && !r.near.on && !r.far.on ? 'new' : r.nw.on ? 'both' : 'rev');
export function guessMode(st: HifzState, memorizedHere: boolean): Mode {
  if (allKept(st)) return 'rev';
  if (wirdOn(st.rv)) return modeOf(st.rv);
  return !anyKept(st) || st.rv.pos !== null || memorizedHere ? 'both' : 'rev';
}
export function template(st: HifzState, r: Wird, mode: Mode, level: Level): Wird {
  const L = LEVELS[level];
  const near = { on: mode === 'both', n: L.window, k: 1, by: 'amt' as const, amt: L.near };
  return {
    ...r,
    pos: near.on && r.pos === null ? inferPosition(st, r.dir) : r.pos,
    nw: { ...r.nw, on: mode !== 'rev', unit: L.unit, amt: L.nw },
    near: { ...near, k: nearDays(near) },
    far: { ...r.far, on: mode !== 'new', mode: 'fixed', amt: allKept(st) ? L.whole : L.far, cap: 0 },
  };
}
export function levelOf(st: HifzState, r: Wird): Level | null {
  const sign = (x: Wird) =>
    JSON.stringify([
      x.nw.on && [x.nw.amt, x.nw.unit],
      x.near.on && [x.near.n, nearSet(x.near)],
      x.far.on && [x.far.mode, x.far.amt, x.far.cap],
    ]);
  const m = modeOf(r);
  return (Object.keys(LEVELS) as Level[]).find((l) => sign(template(st, r, m, l)) === sign(r)) ?? null;
}
/** What a day would hold with these settings. */
export const previewDay = (st: HifzState, rv: Wird, day: number) => dayPlan({ ...st, rv, newD: 0 }, day);

// ── The steps of each amount ──
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const stepIn = (L: readonly number[], v: number, by: number): number => {
  const i = L.indexOf(v);
  return L[clamp((i < 0 ? 0 : i) + by, 0, L.length - 1)];
};
const WINDOWS = [5, 10, 15, 20, 25, 30, 40, 60];
const PER = [3, 4, 5, 6, 7, 10];
export const setNewAmount = (r: Wird, by: number): Wird => ({
  ...r,
  nw: { ...r.nw, amt: clamp(r.nw.amt + by, 1, r.nw.unit === 'pages' ? 10 : 50) },
});
export function setWindow(r: Wird, by: number): Wird {
  const near = { ...r.near, n: stepIn(WINDOWS, r.near.n, by) };
  if (near.by === 'amt') {
    near.amt = Math.min(near.amt ?? 1, near.n);
    near.k = nearDays(near);
  }
  return { ...r, near };
}
export function setNearAmount(r: Wird, by: number): Wird {
  const near = { ...r.near, amt: clamp(nearSet(r.near) + by, 1, r.near.n), by: 'amt' as const };
  return { ...r, near: { ...near, k: nearDays(near) } };
}
export const setNearBy = (r: Wird, by: 'amt' | 'days'): Wird => ({
  ...r,
  near: by === 'days' ? { ...r.near, k: Math.min(14, nearDays(r.near)), by } : { ...r.near, amt: nearSet(r.near), by },
});
export const setNearDays = (r: Wird, by: number): Wird => ({ ...r, near: { ...r.near, k: clamp(r.near.k + by, 1, 14) } });
export function setFarAmount(st: HifzState, r: Wird, by: number): Wird {
  const start = r.far.mode === 'fixed' ? r.far.amt : Math.max(1, farNow(r.far, poolsWith(st, r).far));
  const amt = clamp(start + by, 1, 120);
  return { ...r, far: { ...r.far, mode: 'fixed', amt, cap: r.far.cap && r.far.cap < amt ? 0 : r.far.cap } };
}
export const setFarPer = (r: Wird, by: number): Wird => ({ ...r, far: { ...r.far, per: stepIn(PER, r.far.per, by) } });
export const setFarCap = (r: Wird, by: number): Wird => ({ ...r, far: { ...r.far, cap: clamp(r.far.cap + by * 5, 5, 200) } });
export const toggleDay = (L: readonly number[], d: number): number[] => (L.includes(d) ? L.filter((x) => x !== d) : [...L, d]);

// ── Cycles ──
export const UNITS: Record<CycleUnit, { name: string; count: (n: number) => string }> = {
  ayat: { name: 'آيات', count: nAyat },
  pages: { name: 'أوجه', count: nFaces },
  hizb: { name: 'أحزاب', count: (n) => cnt(n, 'حزب واحد', 'حزبان', 'أحزاب', 'حزبًا') },
  juz: { name: 'أجزاء', count: (n) => cnt(n, 'جزء واحد', 'جزءان', 'أجزاء', 'جزءًا') },
};
/** The next `n` days a cycle falls on. */
export function cycleDates(c: Pick<Cycle, 'start' | 'wd' | 'hit'>, today: number, n: number): number[] {
  const out: number[] = [];
  if (!c.wd.length) return out;
  for (let d = Math.max(today, c.start); out.length < n; d++) if (c.wd.includes(weekday(d)) && c.hit !== d) out.push(d);
  return out;
}
/** Move the last unit of a day to the next day, or the first of the next day here. */
export function moveShare(shares: readonly Segs[], i: number, dir: -1 | 1, units: (s: Segs) => Segs[], join: (u: Segs[]) => Segs): Segs[] {
  const A = units(shares[i]);
  const B = units(shares[i + 1]);
  if (dir < 0) {
    if (A.length < 2) return [...shares];
    B.unshift(A.pop()!);
  } else A.push(B.shift()!);
  return [...shares.slice(0, i), join(A), ...(B.some(some) ? [join(B)] : []), ...shares.slice(i + 2)];
}
