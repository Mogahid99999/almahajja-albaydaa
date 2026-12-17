/**
 * Challenges and shared goals in words, and what to offer of them. What is
 * offered is worked out from what the student did and has in front of them; it
 * is a suggestion that can be changed whole, never a rule.
 */
import type { Doc } from '../db/store';
import type { HifzEvent } from '../engine/events';
import { targetNow, type Challenge, type Target, type TargetKind } from '../engine/metrics';
import { keptOf, newSegment, type HifzState } from '../engine/plan';
import { juzOf, juzStart, weekday } from '../engine/quran';
import { both, faces, minus, size, some, type Seg } from '../engine/segs';
import { ar, cnt, juzSeg, nDays, nDaysNom, nFaces, pageNo, pageSeg, passage, when } from './words';

/** A juz as an amount: twenty pages. */
export const JUZ_PAGES = 20;
const facesOf = (n: number): string => (n % JUZ_PAGES === 0 ? cnt(n / JUZ_PAGES, 'جزء', 'جزأين', 'أجزاء', 'جزءًا') : cnt(n, 'وجه واحد', 'وجهين', 'أوجه', 'وجهًا'));
const sessions = (n: number, of: string): string => cnt(n, `جلسة ${of} واحدة`, `جلستا ${of}`, `جلسات ${of}`, `جلسة ${of}`);
const exams = (n: number): string => cnt(n, 'اختبار قرآن واحد', 'اختباران في القرآن', 'اختبارات في القرآن', 'اختبارًا في القرآن');
export const TARGETS: Record<TargetKind, { name: string; max: number; quick: readonly number[] }> = {
  new: { name: 'حفظ جديد', max: 604, quick: [1, 3, 5, 10, 20] },
  review: { name: 'مراجعة', max: 604, quick: [5, 10, 20, 40, 100] },
  days: { name: 'أيام', max: 90, quick: [3, 5, 7, 14, 30] },
  memo: { name: 'جلسات حفظ', max: 100, quick: [3, 5, 10, 20] },
  revs: { name: 'جلسات مراجعة', max: 100, quick: [3, 5, 10, 20] },
  pair: { name: 'جلسات تسميع معًا', max: 60, quick: [2, 3, 5, 10] },
  exams: { name: 'اختبارات', max: 30, quick: [1, 2, 3, 5] },
};
export const isAmount = (m: TargetKind): m is 'new' | 'review' => m === 'new' || m === 'review';
/** The amount alone: «٥ أوجه», «جزأين», «٧ أيام». */
export const countOf = (m: TargetKind, n: number): string => (isAmount(m) ? facesOf(n) : m === 'days' ? nDaysNom(n) : ar(n));
export function targetText({ m, n, seg }: Target): string {
  if (isAmount(m)) return `${m === 'new' ? 'حفظ' : 'مراجعة'} ${seg ? passage(...seg) : facesOf(n)}`;
  if (m === 'days') return `حفظ أو مراجعة في ${nDays(n)}`;
  return m === 'exams' ? exams(n) : sessions(n, m === 'memo' ? 'حفظ' : m === 'pair' ? 'تسميع معًا' : 'مراجعة');
}
const pages = (n: number) => (n < 0.05 ? ar(0) : ar(String(Math.max(0.5, Math.round(n * 2) / 2)).replace('.', '٫')));
/** What was done of it: «١ من ٥ جلسات». */
export function progressText({ m, n, seg }: Target, now: number): string {
  if (isAmount(m)) {
    const max = seg ? faces([seg]) : n;
    return max < 1.5 ? `${ar(Math.min(99, Math.round((100 * now) / max)))}٪` : `${pages(now)} من ${nFaces(max)}`;
  }
  return `${ar(now)} من ${m === 'days' ? nDays(n) : m === 'exams' ? cnt(n, 'اختبار واحد', 'اختبارين', 'اختبارات', 'اختبارًا') : cnt(n, 'جلسة واحدة', 'جلستين', 'جلسات', 'جلسة')}`;
}
export const spanText = (days: number): string => (days === 7 ? 'أسبوع' : days === 14 ? 'أسبوعان' : days === 30 ? 'شهر' : nDaysNom(days));
export const challengesOf = (docs: ReadonlyMap<string, Doc>): (Challenge & { id: string })[] =>
  [...docs.values()].filter((d) => d.kind === 'challenge' && d.body !== null).map((d) => ({ ...(d.body as Challenge), id: d.key })).sort((x, y) => y.to - x.to || (x.id < y.id ? -1 : 1));
/** How many of the coming days fall on these weekdays. */
export const daysOn = (from: number, days: number, wd: readonly number[] | null): number =>
  Array.from({ length: days }, (_, i) => from + i).filter((d) => !wd?.length || wd.includes(weekday(d))).length;

// ── What to offer ──
export type Offer = { t: Target; days: number; wd: boolean; /** Why this one. */ d: string };
const part = ([a, b]: Seg, n: number): Seg => [a, Math.min(b, pageSeg(Math.min(604, pageNo(a) + n - 1))[1])];
/** A little above what one did, and at least one more. */
const above = (did: number): number => Math.max(Math.floor(did) + 1, Math.round(did * 1.15));
export const sameTarget = (x: Target, y: Target): boolean => x.m === y.m && (x.seg && y.seg ? x.seg[0] === y.seg[0] && x.seg[1] === y.seg[1] : !x.seg === !y.seg);

/** At most five, each from something real; `taken` are the ones going on already. */
export function offers(E: readonly HifzEvent[], st: HifzState, today: number, wd: readonly number[], taken: readonly Target[] = [], withExams = true): Offer[] {
  const K = keptOf(st);
  const L: Offer[] = [];
  const span = (m: TargetKind) => targetNow(E, { m, n: 0 }, today - 28, today - 1);
  const add = (t: Target, days: number, d: string, plan = false) => L.push({ t, days, d, wd: plan });

  // The juz nearest to being whole.
  const near = Array.from({ length: 30 }, (_, j) => ({ j, gap: minus([juzSeg(j + 1)], K) }))
    .map((x) => ({ ...x, left: faces(x.gap) })).filter((x) => x.left > 0 && x.left <= 10 && size(x.gap) < juzStart(x.j + 1) - juzStart(x.j))
    .sort((x, y) => x.left - y.left)[0];
  const next = newSegment(st, K);
  if (near) {
    const all = near.gap.length === 1 && near.left <= 5;
    const seg = all ? near.gap[0] : part(near.gap[0], 3);
    add({ m: 'new', n: 0, seg }, near.left > 2 ? 30 : 14, all ? `يكتمل به الجزء ${ar(near.j + 1)} في محفوظك` : `بقي ${nFaces(near.left)} من الجزء ${ar(near.j + 1)}`);
  } else if (next && some(K)) add({ m: 'new', n: 0, seg: part([next[0], 6235], 2) }, 14, 'من حيث يقف حفظك');
  const made = span('new');
  if (made >= 1) add({ m: 'new', n: Math.min(604, above(made)) }, 30, `أعلى قليلًا من شهرك الماضي: ${nFaces(made)}`);
  else if (!some(K)) add({ m: 'new', n: 2 }, 14, 'بداية هادئة');

  // What was left longest, the weaker first.
  const old = st.ranges.filter((r) => r.st === 'kept' && today - r.last >= 10).sort((x, y) => x.last - 60 * (1 - x.str) - (y.last - 60 * (1 - y.str)))[0];
  if (old) {
    const whole = both([juzSeg(juzOf(old.a) + 1)], K).find(([a, b]) => old.a >= a && old.a <= b)!;
    add({ m: 'review', n: 0, seg: part([old.a, whole[1]], 5) }, 7, `آخر مراجعته ${when(old.last, today)}`);
  }
  const went = span('review');
  const has = faces(K);
  if (went >= 4) add({ m: 'review', n: Math.min(604, above(went)) }, 30, `أعلى قليلًا من شهرك الماضي: ${nFaces(went)}`);
  else if (has >= 3) add({ m: 'review', n: Math.min(40, Math.round(has)) }, 30, has <= 40 ? 'بقدر محفوظك كله' : 'جزءان من محفوظك');

  const due = daysOn(today, 14, wd);
  if (wd.length) add({ m: 'days', n: due }, 14, 'أيام خطتك كلها، وأيام الراحة خارج الحساب', true);
  else add({ m: 'days', n: 5 }, 7, 'خمسة أيام تختارها من الأسبوع');
  if (withExams && has >= 1) add({ m: 'exams', n: 2 }, 14, 'تعرف بها مواضع ضعفك، ولا تغيّر ثبات محفوظك');
  return L.filter((x) => !taken.some((t) => sameTarget(t, x.t))).slice(0, 5);
}
