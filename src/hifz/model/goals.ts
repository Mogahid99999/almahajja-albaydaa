/** Goals in words (prototype: core.js). A goal counts; it adds nothing to the day's portion. */
import { suraStart } from '../engine/quran';
import { goalMax, goalNow, type Goal } from '../engine/metrics';
import type { HifzState } from '../engine/plan';
import type { HifzEvent } from '../engine/events';
import { ar, cnt, dayDate, nAyat, nPages, nSessions, passage } from './words';

export const PERIODS: Record<Goal['per'], string> = { day: 'كل يوم', week: 'كل أسبوع', month: 'كل شهر', date: 'بتاريخ انتهاء', open: 'دون تاريخ' };
const KINDS: Record<Goal['per'], string> = { day: 'هدف يومي', week: 'هدف أسبوعي', month: 'هدف شهري', date: '', open: 'هدف مفتوح' };
export const METRICS: Record<Goal['m'], { name: string; count: (n: number) => string; min: number; max: number; first: number }> = {
  ayat: { name: 'آيات جديدة', count: nAyat, min: 1, max: 200, first: 10 },
  pages: { name: 'صفحات', count: nPages, min: 1, max: 604, first: 5 },
  suras: { name: 'سور كاملة', count: (n) => cnt(n, 'سورة واحدة', 'سورتان', 'سور', 'سورة'), min: 1, max: 114, first: 10 },
  juz: { name: 'أجزاء كاملة', count: (n) => cnt(n, 'جزء واحد', 'جزءان', 'أجزاء', 'جزءًا'), min: 1, max: 30, first: 1 },
  memo: { name: 'جلسات حفظ', count: nSessions, min: 1, max: 60, first: 3 },
  review: { name: 'جلسات مراجعة', count: nSessions, min: 1, max: 60, first: 4 },
  range: { name: 'نطاق محدد', count: nAyat, min: 1, max: 1, first: 1 },
};
export const EXAMPLES = [['week', 'ayat', 10], ['day', 'pages', 5], ['week', 'review', 4], ['month', 'ayat', 50]] as const;
export const newGoal = (today: number): Goal => ({ per: 'week', m: 'ayat', k: 10, a: suraStart(66), b: suraStart(67) - 1, on: true, from: today, end: today + 30 });
export function goalTitle(g: Goal): string {
  if (g.m === 'range') return `حفظ ${passage(g.a, g.b)}`;
  if (g.m === 'ayat') return `حفظ ${nAyat(g.k)}`;
  if (g.m === 'pages') return `${nPages(g.k)}، حفظًا أو مراجعة`;
  if (g.m === 'memo') return `${nSessions(g.k)} للحفظ`;
  if (g.m === 'review') return `${nSessions(g.k)} للمراجعة`;
  return `بلوغ ${METRICS[g.m].count(g.k)}`;
}
export const goalWhen = (g: Goal): string => (g.per === 'date' ? `حتى ${dayDate(g.end)}` : KINDS[g.per]);
export const goalSentence = (g: Goal): string => `${goalTitle(g)} ${g.per === 'date' ? goalWhen(g) : g.per === 'open' ? '' : PERIODS[g.per]}`.trim();
export const goalState = (E: readonly HifzEvent[], st: HifzState, g: Goal, today: number): { now: number; max: number; text: string } => {
  const max = goalMax(g);
  const now = Math.min(goalNow(E, st, g, today), max);
  return { now, max, text: now >= max ? 'تم بحمد الله' : `${ar(now)} من ${ar(max)}` };
};
