/** الطلاب: registered students by what they did in the period. Guests are counted elsewhere, never listed. */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import type { Seg } from '@/api/adminQuran';
import { useQuranStudents } from '@/hooks/useAdminQuran';

import { DataTable, Loading, Note, Pager, Pills, Section, useQuranFilters } from './kit';
import { dayText, n } from './words';

export const SEGS: readonly (readonly [Seg, string])[] = [
  ['all', 'كل مستخدمي القرآن'], ['mushaf', 'قرؤوا في المصحف'], ['hifz', 'استعملوا الحفظ'], ['opened', 'فتحوا الحفظ ولم يبدؤوا'],
  ['started', 'بدؤوا ولم يُتمّوا جلسة'], ['done', 'أتمّوا جلسة'], ['exam', 'اختبروا'], ['listen', 'استمعوا للقراء'], ['pair', 'سمّعوا مع رفيق'],
  ['plan', 'لهم خطة حفظ'], ['noplan', 'بلا خطة'], ['back7', 'عادوا بعد ٧ أيام أو أكثر'], ['back30', 'عادوا بعد ٣٠ يومًا أو أكثر'], ['stopped', 'توقّفوا عن استعمال الحفظ'],
];
const SORTS = [['last', 'الأحدث نشاطًا'], ['days', 'أكثر أيامًا'], ['sessions', 'أكثر جلسات'], ['name', 'الاسم']] as const;
const SIZE = 25;

export function Students() {
  const f = useQuranFilters();
  const router = useRouter();
  const seg = (f.raw.seg as Seg) ?? 'all';
  const sort = f.raw.sort ?? 'last';
  const page = Number(f.raw.page ?? 0) || 0;
  const [text, setText] = useState(f.raw.q ?? '');
  useEffect(() => {
    const t = setTimeout(() => text !== (f.raw.q ?? '') && f.set({ q: text || undefined, page: undefined }), 400);
    return () => clearTimeout(t);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useQuranStudents(f.span, { seg, q: f.raw.q, sort, page, size: SIZE });
  const d = q.data;
  return (
    <View>
      <Section title="الطلاب" hint={`${SEGS.find(([k]) => k === seg)?.[1]} · ${f.label}. الزوار لا يُعرضون بأسماء.`}>
        <Pills small items={SEGS} value={seg} onPick={(s) => f.set({ seg: s, page: undefined })} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <TextInput value={text} onChangeText={setText} placeholder="ابحث بالاسم أو البريد" accessibilityLabel="بحث"
            style={{ flexGrow: 1, minWidth: 200, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input, backgroundColor: colors.surfaceWhite }} />
          <Pills small items={SORTS} value={sort as (typeof SORTS)[number][0]} onPick={(s) => f.set({ sort: s, page: undefined })} />
        </View>
        {!d ? <Loading q={q} /> : (
          <>
            <DataTable
              cols={['الطالب', 'أيام النشاط', 'أول يوم', 'آخر يوم', 'جلسات', 'اختبارات', 'آيات حفظها']}
              rows={d.rows.map((r) => [r.name, n(r.days), dayText(r.first), dayText(r.last), n(r.sessions), n(r.exams), n(r.nw)])}
              onRow={(i) => router.push(`/admin/user/${d.rows[i].id}?tab=quran` as never)}
              widths={[170, 90, 110, 110, 70, 70, 90]}
            />
            <Pager page={page} total={d.total} size={SIZE} onPage={(p) => f.set({ page: String(p) })} />
          </>
        )}
        <Note>«توقّفوا» يعني أنهم لم يستعملوا الحفظ في التطبيق منذ ٣٠ يومًا، ولا يعني أنهم توقّفوا عن الحفظ نفسه.</Note>
      </Section>
    </View>
  );
}
