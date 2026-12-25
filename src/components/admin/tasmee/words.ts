/** The words of «تحسين التسميع الذكي» (admin). */
import type { ComplaintWhy, ReportState, TasmeeConfig, TasmeeOs } from '@/api/tasmeeAi';
import { n } from '@/components/admin/quran/words';
import { toArabicDigits } from '@/lib/format';

export const WHY: Record<ComplaintWhy, string> = {
  right: 'قرأها صحيحة', stop: 'أوقفه وقراءته صحيحة', missed: 'لم ينتبه لخطئه', note: 'ملاحظة غير صحيحة', slow: 'تأخر ظهور الكلمات',
  deaf: 'لم يسمعه أو لم يتابعه', early: 'أظهر كلمات لم يقرأها', voice: 'صوت التطبيق', crash: 'علّق أو أُغلق', other: 'مشكلة أخرى',
};
export const STATE: Record<ReportState, string> = { new: 'جديد', app: 'خطأ من التطبيق', reader: 'خطأ من القارئ', fixed: 'أُصلح' };
export const HOW: Record<string, string> = { read: 'قرأها بعد التوقف', voiced: 'نطقها له التطبيق', peeked: 'كشفها', disputed: 'قال: قرأتها صحيحة', left: 'لم يقرأها' };
export const LENIENT = [['0', 'المعتاد'], ['1', 'متسامح'], ['2', 'متسامح جدًا']] as const;
export const SYSTEMS: readonly (readonly [TasmeeOs, string])[] = [['android', 'أندرويد'], ['ios', 'آيفون']];
/** How many for every 50 ayat, to one decimal. */
export const per50 = (x: number, ayat: number): string => (ayat ? toArabicDigits((Math.round((x * 500) / ayat) / 10).toFixed(1)).replace('.', '٫') : '—');

const yes = (b: boolean) => (b ? 'يعمل' : 'متوقف');
/** What a saving changed from the one before it, in a line. */
export function changed(now: TasmeeConfig, was: TasmeeConfig | undefined): string {
  if (!was) return 'أول إعداد';
  const L: string[] = [];
  if (now.on !== was.on) L.push(`الميزة: ${yes(now.on)}`);
  for (const [k, name] of SYSTEMS) if (!!now.off?.includes(k) !== !!was.off?.includes(k)) L.push(`${name}: ${yes(!now.off?.includes(k))}`);
  if (now.pct !== was.pct) L.push(`النسبة: ${n(now.pct)}٪`);
  if (now.ask !== was.ask) L.push(`النافذة: ${now.ask ? 'تظهر' : 'مسحوبة'}`);
  if (now.collect !== was.collect) L.push(`استقبال التقارير: ${yes(now.collect)}`);
  if (now.lenient !== was.lenient) L.push(`التشدد: ${LENIENT[now.lenient][1]}`);
  if (now.letters !== was.letters) L.push(`ملاحظات التشكيل: ${yes(now.letters)}`);
  if (now.madd !== was.madd) L.push(`ملاحظات المد: ${yes(now.madd)}`);
  if (JSON.stringify(now.skip) !== JSON.stringify(was.skip)) L.push(`الكلمات المستثناة: ${n(now.skip.length)}`);
  if (JSON.stringify(now.models) !== JSON.stringify(was.models) || now.ram !== was.ram || now.app !== was.app) L.push('الجوالات');
  if (JSON.stringify(now.texts) !== JSON.stringify(was.texts)) L.push('النصوص');
  return L.join('، ') || 'دون تغيير';
}
