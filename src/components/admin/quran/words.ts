/** Names, dates and numbers of «القرآن الكريم» (admin). Passages come from the app's own mushaf index. */
import { SHAPES, typeOf } from '@/hifz/engine/exam';
import { TYPE_NAME } from '@/hifz/ui/exam';
import { READY, readyName } from '@/hifz/data/exams';
import { ayahName, passages, suraName } from '@/hifz/model/words';
import { arNum, toArabicDigits } from '@/lib/format';
import type { Ranges } from '@/api/adminQuran';

export const n = (x: number | null | undefined): string => (x == null ? '—' : arNum(Math.round(x)));
export const pct = (part: number, whole: number): string => (whole ? `${toArabicDigits(String(Math.round((part / whole) * 100)))}٪` : '—');
export const pctOf = (x: number | null | undefined): string => (x == null ? '—' : `${toArabicDigits(String(Math.round(x)))}٪`);

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const dayDate = (day: number): Date => new Date(day * 86_400_000);
/** 18 ديسمبر 2026 */
export const dayText = (day: number | null | undefined, year = true): string => {
  if (day == null) return '—';
  const d = dayDate(day);
  return toArabicDigits(`${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year ? ` ${d.getUTCFullYear()}` : ''}`);
};
export const isoOf = (day: number): string => dayDate(day).toISOString().slice(0, 10);
export const dayOfIso = (iso: string): number => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
/** Today in Makkah, as the server counts it. */
export const makkahToday = (): number => Math.floor((Date.now() + 3 * 3_600_000) / 86_400_000);

export const minutes = (sec: number | null | undefined): string => {
  if (!sec) return '—';
  if (sec < 60) return `${toArabicDigits(String(Math.round(sec)))} ث`;
  const m = Math.round(sec / 60);
  return m < 60 ? `${toArabicDigits(String(m))} د` : `${toArabicDigits(String(Math.floor(m / 60)))} س ${toArabicDigits(String(m % 60))} د`;
};
export const size = (kb: number | null | undefined): string => {
  if (!kb) return '—';
  if (kb < 1024) return `${toArabicDigits(String(Math.round(kb)))} ك.ب`;
  const mb = kb / 1024;
  return mb < 1024 ? `${toArabicDigits(mb.toFixed(1)).replace('.', '٫')} م.ب` : `${toArabicDigits((mb / 1024).toFixed(2)).replace('.', '٫')} ج.ب`;
};

export const KIND: Record<string, string> = {
  new: 'حفظ', review: 'مراجعة', test: 'تسميع', random: 'مواضع عشوائية', prior: 'محفوظ سابق', remove: 'إزالة من المحفوظ', external: 'خارج التطبيق', quiz: 'اختبار', pair: 'تسميع مباشر',
};
export const SELF = ['—', 'احتاج النص كثيرًا', 'تعثّر في مواضع', 'بسهولة'];
export const MODE: Record<string, string> = { new: 'جديد (ديناميكي)', fit: 'يناسبك (مخصص)', ready: 'جاهز (ثابت)', mt: 'متشابهات (ديناميكي)', redo: 'تدريب على الأخطاء (مخصص)' };
export const MODE_GROUP: Record<string, 'fixed' | 'dynamic' | 'personal'> = { ready: 'fixed', new: 'dynamic', mt: 'dynamic', fit: 'personal', redo: 'personal' };
export const LEVEL: Record<string, string> = { '1': 'سهل', '2': 'متوسط', '3': 'صعب', grow: 'تدريجي' };
const SHAPE_NAME: Record<string, string> = { mtc: 'المتشابهات: إكمال', mts: 'المتشابهات: السورة', mtd: 'المتشابهات: الفرق' };
export const shapeName = (i: number | string): string => {
  const k = SHAPES[Number(i)];
  return k ? SHAPE_NAME[k] ?? TYPE_NAME[typeOf(k)] : 'نوع أحدث';
};
export const WHY: Record<string, string> = {
  left: 'أنهاها أحدهما', time: 'انتهى الوقت', conn: 'انقطع الاتصال', admin: 'أوقفتها الإدارة', cancel: 'أُلغي الطلب', declined: 'اعتذر الرفيق',
  late: 'لم يُرد عليه', away: 'لم يحضر أحدهما', long: 'طال الانتظار', full: 'الطابور ممتلئ', off: 'الخدمة متوقفة', other: 'طلب آخر قائم',
  none: 'لم يدخل أحد', one: 'دخل واحد فقط', rooms: 'خادم الصوت', '?': 'غير مسجَّل',
};
export const PAIR_ST: Record<string, string> = { ask: 'طلب', yes: 'موعد مقبول', no: 'مرفوض', done: 'انتهت' };

export const passageOf = (...L: Ranges[]): string => {
  const all = L.flatMap((x) => x ?? []).sort((a, b) => a[0] - b[0]);
  return all.length ? passages(all) : '—';
};
export const examTitle = (m: string, t: string | null): string => {
  const r = t ? READY.find((x) => x.id === t) : undefined;
  return r ? readyName(r) : MODE[m] ?? m;
};
export { ayahName, suraName };
