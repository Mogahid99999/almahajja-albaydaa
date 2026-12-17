/**
 * How the memorization screens say numbers, days and passages (prototype:
 * core.js and the head of f.js). Pure: the caller gives today's day number.
 */
import { ar, SURAS } from '@/mushaf/quran';

import { keptOf, type HifzState, type PlanItem } from '../engine/plan';
import { AYAH_COUNT, hizbStart, juzOf, juzStart, pageOf, pageStart, RUB, suraOf, suraStart, weekday } from '../engine/quran';
import { both, size, type Seg, type Segs } from '../engine/segs';

export { ar };

// ── Units, 1-based as the student names them ──
export const nOf = (g: number): number => g - suraStart(suraOf(g)) + 1;
export const suraName = (s: number): string => SURAS[s][2];
export const ayahCount = (s: number): number => SURAS[s][1];
export const suraSeg = (s: number): Seg => [suraStart(s), suraStart(s + 1) - 1];
export const juzSeg = (j: number): Seg => [juzStart(j - 1), juzStart(j) - 1];
export const hizbSeg = (h: number): Seg => [hizbStart(h - 1), hizbStart(h) - 1];
/** `r` counts from 0 to 239. */
export const rubSeg = (r: number): Seg => [RUB[r], (r < 239 ? RUB[r + 1] : AYAH_COUNT) - 1];
export const pageSeg = (p: number): Seg => [pageStart(p - 1), pageStart(p) - 1];
export const pageNo = (g: number): number => pageOf(g) + 1;
export const juzNo = (g: number): number => juzOf(g) + 1;

// ── Counting ──
export function cnt(n: number, one: string, two: string, few: string, many: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${ar(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
}
export const nAyat = (n: number) => (n === 0 ? 'لا آيات' : cnt(n, 'آية واحدة', 'آيتان', 'آيات', 'آية'));
export const nAyatObj = (n: number) => cnt(n, 'آية واحدة', 'آيتين', 'آيات', 'آية');
export const nPages = (n: number) => (n === 0 ? 'لا صفحات' : cnt(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة'));
export const nDays = (n: number) => cnt(n, 'يوم واحد', 'يومين', 'أيام', 'يومًا');
export const nDaysNom = (n: number) => cnt(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');
export const everyDays = (n: number) => cnt(n, 'يوم', 'يومين', 'أيام', 'يومًا');
export const nMin = (n: number) => (n < 1 ? 'أقل من دقيقة' : cnt(n, 'دقيقة', 'دقيقتان', 'دقائق', 'دقيقة'));
/** Minutes and seconds: ٤:٠٥. */
export const minSec = (sec: number): string => `${ar(Math.floor(sec / 60))}:${ar(String(Math.floor(sec % 60)).padStart(2, '0'))}`;
export const nSessions = (n: number) => (n === 0 ? 'لا جلسات' : cnt(n, 'جلسة واحدة', 'جلستان', 'جلسات', 'جلسة'));
export const nSpots = (n: number) => cnt(n, 'موضع واحد', 'موضعان', 'مواضع', 'موضعًا');
export const nNotes = (n: number) => cnt(n, 'ملاحظة واحدة', 'ملاحظتان', 'ملاحظات', 'ملاحظة');
export const nChanges = (n: number) => cnt(n, 'تغيير واحد', 'تغييران', 'تغييرات', 'تغييرًا');
export const nChangesObj = (n: number) => cnt(n, 'تغييرًا واحدًا', 'تغييرين', 'تغييرات', 'تغييرًا');
export const nJuz = (n: number) => cnt(n, 'جزء', 'جزأين', 'أجزاء', 'جزءًا');
export const nTimes = (n: number) => (n ? cnt(n, 'مرة واحدة', 'مرتان', 'مرات', 'مرة') : 'بلا حد');
export const nTimesObj = (n: number) => cnt(n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة');
export const nQuestions = (n: number) => cnt(n, 'سؤال واحد', 'سؤالان', 'أسئلة', 'سؤالًا');
/** Pages of the mushaf as an amount: «وجه». */
export function nFaces(w: number): string {
  const n = Math.round(w);
  return n < 1 ? 'أقل من وجه' : cnt(n, 'وجه واحد', 'وجهان', 'أوجه', 'وجهًا');
}
/** An amount: pages, or ayat when it is less than three quarters of a page. */
export const amount = (w: number, ayat: number): string => (w < 0.75 ? nAyat(ayat) : nFaces(w));

/** Minutes: a page reviewed, an ayah memorized. */
export const REVIEW_MIN = 2;
export const planMinutes = (items: readonly PlanItem[]): number =>
  items.reduce((t, x) => t + (x.k === 'new' ? x.n * 2.6 : x.w * REVIEW_MIN), 0);
export function nTime(min: number): string {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return nMin(m);
  const halves = Math.round(m / 30);
  const h = Math.floor(halves / 2);
  return cnt(h, 'ساعة', 'ساعتان', 'ساعات', 'ساعة') + (halves % 2 ? ' ونصف' : '');
}

// ── Days ──
const DAY = 864e5;
export const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
/** Saturday first, as elsewhere in the app. */
export const WEEK = [6, 0, 1, 2, 3, 4, 5];
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
/** The student's own calendar day. */
export const dayOf = (d: Date): number => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
export const dayName = (d: number): string => WEEKDAYS[weekday(d)];
export function dayDate(d: number): string {
  const x = new Date(d * DAY);
  return `${ar(x.getUTCDate())} ${MONTHS[x.getUTCMonth()]}`;
}
/** Months are counted from year 0. */
export function monthOf(d: number): number {
  const x = new Date(d * DAY);
  return x.getUTCFullYear() * 12 + x.getUTCMonth();
}
/** Its first day, and how many it has. */
export function monthDays(m: number): [first: number, n: number] {
  const at = (k: number) => Math.round(Date.UTC(Math.floor(k / 12), k % 12, 1) / DAY);
  return [at(m), at(m + 1) - at(m)];
}
export const monthTitle = (m: number): string => `${MONTHS[m % 12]} ${ar(Math.floor(m / 12))}`;
export function when(d: number, today: number): string {
  const n = d - today;
  if (n === 0) return 'اليوم';
  if (n === 1) return 'غدًا';
  if (n === -1) return 'أمس';
  if (n > 1 && n < 7) return dayName(d);
  return n < 0 && n > -30 ? `قبل ${nDays(-n)}` : dayDate(d);
}
export function weekdaysText(L: readonly number[]): string {
  if (L.length === 7) return 'كل يوم';
  if (!L.length) return 'لا أيام محددة';
  if (L.length === 1) return `كل ${WEEKDAYS[L[0]]}`;
  if (L.length === 6) return `كل يوم إلا ${WEEKDAYS[WEEK.find((d) => !L.includes(d))!]}`;
  return WEEK.filter((d) => L.includes(d)).map((d) => WEEKDAYS[d]).join('، ');
}
/** '20:00' → «٨:٠٠ م» */
export function clock(t: string): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${ar(`${h % 12 || 12}:${String(m).padStart(2, '0')}`)} ${h < 12 ? 'ص' : 'م'}`;
}

// ── Passages ──
export function passage(a: number, b: number): string {
  if (a === 0 && b === AYAH_COUNT - 1) return 'القرآن كاملًا';
  const s = suraOf(a);
  const e = suraOf(b);
  if (s === e) {
    if (a === suraStart(s) && b === suraStart(s + 1) - 1) return `سورة ${suraName(s)}`;
    return `${suraName(s)} ${ar(nOf(a))}${a === b ? '' : `–${ar(nOf(b))}`}`;
  }
  const j = juzNo(a);
  const k = juzNo(b);
  if (a === juzSeg(j)[0] && b === juzSeg(k)[1]) return j === k ? `الجزء ${ar(j)}` : `الأجزاء ${ar(j)}–${ar(k)}`;
  const r = RUB.indexOf(a);
  if (r >= 0 && r % 4 === 0 && b === hizbSeg(r / 4 + 1)[1]) return `الحزب ${ar(r / 4 + 1)}`;
  const from = a === suraStart(s) ? suraName(s) : `${suraName(s)} ${ar(nOf(a))}`;
  const to = b === suraStart(e + 1) - 1 ? suraName(e) : `${suraName(e)} ${ar(nOf(b))}`;
  return `من ${from} إلى ${to}`;
}
export const passages = (L: Segs): string =>
  passage(...L[0]) + (L.length > 1 ? ` و${cnt(L.length - 1, 'موضع آخر', 'موضعان آخران', 'مواضع أخرى', 'موضعًا آخر')}` : '');
export const ayahName = (g: number): string => `${suraName(suraOf(g))} · آية ${ar(nOf(g))}`;
export const pagesText = (a: number, b: number): string => {
  const x = pageNo(a);
  const y = pageNo(b);
  return x === y ? `ص ${ar(x)}` : `ص ${ar(x)}–${ar(y)}`;
};

/** How much of a passage is memorized, 0–1. */
export const keptShare = (K: Segs, a: number, b: number): number => size(both(K, [[a, b]])) / (b - a + 1);
export const keptIn = (st: Pick<HifzState, 'ranges'>, L: Segs): number => size(both(keptOf(st), L));
export const LEVELS = ['لم يُسجّل', 'قيد الحفظ', 'يحتاج مراجعة', 'متوسط الثبات', 'ثابت'] as const;
/** First words of an ayah, exactly as in the text; a «۞» does not count as one. */
export function firstWords(text: readonly string[], g: number, n = 5): string {
  const w = text[g].split(' ');
  return w.slice(0, w[0] === '۞' ? n + 1 : n).join(' ');
}
