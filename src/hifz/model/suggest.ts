/** What to offer when the student starts by themselves (prototype: f.js sug/lastOf). A suggestion, never a rule. */
import type { LastPicks } from '../store';
import { newSegment, keptOf, type DayPlan, type HifzState } from '../engine/plan';
import { both, size, some, type Seg, type Segs } from '../engine/segs';
import type { Start } from './picker';
import { pageNo, pageSeg } from './words';

/** Memorized passages, the weakest and longest unreviewed first. */
const weakest = (st: HifzState, today: number) =>
  st.ranges.filter((r) => r.st === 'kept').sort((a, b) => a.str - (today - a.last) / 90 - (b.str - (today - b.last) / 90));
const twoPages = (r: { a: number; b: number }): Seg => [r.a, Math.min(r.b, pageSeg(Math.min(604, pageNo(r.a) + 1))[1])];

/** Kept clear of today's portion where possible, so nothing is done twice. */
export function suggest(st: HifzState, plan: DayPlan, today: number, k: Start): Seg | null {
  if (k === 'new') return newSegment(st);
  const all = weakest(st, today);
  if (!all.length) return null;
  const asked = plan.items.flatMap((x) => x.segs);
  const free = all.filter((r) => r.last !== today && !some(both([twoPages(r)], asked)));
  const L = free.length ? free : all;
  return twoPages(k === 'test' ? L[L.length - 1] : L[0]);
}
/** The part of today's portion this passage is, or ''. */
export const sourceOf = (plan: DayPlan, k: Start, [a, b]: Seg): string =>
  plan.items.find((x) => (k === 'new') === (x.k === 'new') && x.segs.some((s) => s[0] === a && s[1] === b))?.key ?? '';
export const wasKept = (st: HifzState, k: Start, L: Segs): boolean => {
  const n = size(both(keptOf(st), L));
  return k === 'new' ? n === size(L) : n > 0;
};
/** The last choice of this action; dropped when it no longer means the same. */
export function lastPick(last: LastPicks, st: HifzState, k: Start, offered: Seg | null): Segs | null {
  const p = last[k];
  if (!p || (offered && p.L.length === 1 && p.L[0][0] === offered[0] && p.L[0][1] === offered[1])) return null;
  const now = wasKept(st, k, p.L);
  return (k === 'new' ? now && !p.kept : !now && p.kept) ? null : p.L;
}
