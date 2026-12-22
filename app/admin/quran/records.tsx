/**
 * السجلات — /admin/quran/records  (admin only). Sessions, exam attempts and live recitations
 * one by one, with the period and filters they were opened with. No note, recording or
 * companion message is ever read: only the passage, the time and how it went.
 */
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { AdminShell } from '@/components/admin/AdminShell';
import { DataTable, Filters, Loading, Note, Pager, Pills, Section, suraLabel, useQuranFilters } from '@/components/admin/quran/kit';
import { dayText, examTitle, KIND, LEVEL, minutes, n, PAIR_ST, passageOf, pct, SELF, WHY } from '@/components/admin/quran/words';
import type { PairRow, RecordRow } from '@/api/adminQuran';
import { useAdminOnly } from '@/hooks/useAdminGuard';
import { useQuranRecords } from '@/hooks/useAdminQuran';
import { arDateTime } from '@/lib/format';

const KINDS = [['session', 'كل الجلسات'], ['new', 'حفظ'], ['review', 'مراجعة'], ['test', 'تسميع'], ['random', 'مواضع عشوائية'], ['quiz', 'اختبارات'], ['pair', 'تسميع مباشر'], ['prior', 'محفوظ سابق'], ['remove', 'إزالة']] as const;
const SIZE = 25;

export default function QuranRecords() {
  useAdminOnly();
  const router = useRouter();
  const f = useQuranFilters();
  const kind = f.raw.kind ?? 'session';
  const page = Number(f.raw.page ?? 0) || 0;
  const num = (x?: string) => (x ? Number(x) : undefined);
  const q = useQuranRecords(f.span, {
    kind, user: f.raw.user, sura: num(f.raw.sura), juz: num(f.raw.juz), mode: f.raw.mode, timed: f.raw.timed as '0' | '1' | undefined, why: f.raw.why, page, size: SIZE,
  });
  const d = q.data;
  const student = (id: string) => router.push(`/admin/user/${id}?tab=quran` as never);
  const more = [f.raw.sura ? suraLabel(Number(f.raw.sura)) : '', f.raw.juz ? `الجزء ${n(Number(f.raw.juz))}` : '', f.raw.why ? WHY[f.raw.why] : '', f.raw.timed ? (f.raw.timed === '1' ? 'بوقت' : 'بلا وقت') : ''].filter(Boolean);
  return (
    <AdminShell active="quran" breadcrumb="القرآن الكريم · السجلات">
      <Filters who={false} platform={false} />
      <Section title="السجلات" hint={[f.label, ...more].join(' · ') + '. المسجّلون فقط.'}>
        <Pills small items={KINDS} value={kind as (typeof KINDS)[number][0]} onPick={(k) => f.set({ kind: k, page: undefined, mode: undefined, timed: undefined, why: undefined })} />
        {more.length || f.raw.user ? (
          <Pills small items={[['x', 'أزل التصفية الإضافية']] as const} value={'' as 'x'} onPick={() => f.set({ sura: undefined, juz: undefined, why: undefined, timed: undefined, user: undefined, page: undefined })} />
        ) : null}
        {!d ? <Loading q={q} /> : kind === 'pair' ? (
          <DataTable
            cols={['طلب', 'مع', 'الحالة', 'اليوم', 'المدة', 'كيف انتهت']}
            rows={(d.rows as PairRow[]).map((r) => [r.an, r.bn, PAIR_ST[r.st] ?? r.st, r.day != null ? dayText(r.day) : arDateTime(r.at), minutes(r.sec), r.why ? WHY[r.why] ?? r.why : '—'])}
            onRow={(i) => student((d.rows[i] as PairRow).a)}
            widths={[140, 140, 90, 120, 70, 130]}
          />
        ) : kind === 'quiz' ? (
          <DataTable
            cols={['الطالب', 'الاختبار', 'اليوم', 'النتيجة', 'لم يُجب', 'الوقت', 'الصعوبة']}
            rows={(d.rows as RecordRow[]).map((r) => {
              const x = r.exam;
              return [r.name, x ? examTitle(x.m, x.t) : '—', dayText(r.day), x ? `${n(x.ok)} من ${n(x.out ? x.n : x.a)} (${pct(x.ok, x.out ? x.n : x.a)})` : '—',
                x ? n(Math.max(0, x.n - x.a)) : '—', `${minutes(r.dur)}${x?.lim ? ` من ${n(x.lim)} د` : ''}${x?.out ? '، انتهى الوقت' : ''}`, x?.lv != null ? LEVEL[String(x.lv)] ?? String(x.lv) : '—'];
            })}
            onRow={(i) => student((d.rows[i] as RecordRow).user)}
            widths={[140, 150, 110, 110, 60, 140, 70]}
          />
        ) : (
          <DataTable
            cols={['الطالب', 'النوع', 'الموضع', 'اليوم', 'المدة', 'التكرار', 'تقديره']}
            rows={(d.rows as RecordRow[]).map((r) => [r.name, KIND[r.kind] ?? r.kind, r.kind === 'random' ? `${n(r.n)} مواضع` : passageOf(r.nw, r.ks, r.pr, r.rm), dayText(r.day), minutes(r.dur), n(r.rp), SELF[r.self ?? 0]])}
            onRow={(i) => student((d.rows[i] as RecordRow).user)}
            widths={[140, 90, 220, 110, 70, 60, 120]}
          />
        )}
        {d ? <Pager page={page} total={d.total} size={SIZE} onPage={(p) => f.set({ page: String(p) })} /> : null}
        <Note>الملاحظات الخاصة والتسجيلات الصوتية ورسائل الرفقاء لا تصل إلى الخادم أو لا تُقرأ هنا. ما يسجّله الطالب عن حفظه تقدير منه، لا شهادة إتقان.</Note>
      </Section>
      <View style={{ height: 12 }} />
    </AdminShell>
  );
}
