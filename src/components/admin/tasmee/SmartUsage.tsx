/** «التسميع الذكي» in the Quran page: how much it is used. Numbers from everyone who uses it; what was recited is not here. */
import React from 'react';
import { View } from 'react-native';

import { Kpi, KpiRow, fillDays, Lines, Loading, Note, Section, useQuranFilters } from '@/components/admin/quran/kit';
import { dayOfIso, makkahToday, minutes, n } from '@/components/admin/quran/words';
import { useSmartUsage } from '@/hooks/useAdminTasmee';

export function SmartUsage() {
  const f = useQuranFilters();
  const q = useSmartUsage(f.span);
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const lo = f.span.from ? dayOfIso(f.span.from) : Math.min(makkahToday(), ...d.series.map((x) => x[0]));
  const { days, cols } = fillDays(d.series, lo, dayOfIso(f.span.to!), 3);
  return (
    <View>
      <Section title="من يستعمل التسميع الذكي" hint="أعداد من كل من يستعمله، دون ما قرأه">
        <KpiRow>
          <Kpi label="طلاب استعملوه" value={d.users} prev={d.prev.users} hint={`منهم ${n(d.guests)} ضيف`} big />
          <Kpi label="استعملوه أول مرة" value={d.new} />
          <Kpi label="عادوا إليه في يوم آخر" value={d.back} />
          <Kpi label="آخر يوم في الفترة" value={d.today} />
          <Kpi label="آخر ٧ أيام" value={d.d7} />
        </KpiRow>
        <Lines days={days} series={[{ name: 'طلاب', values: cols[0] }, { name: 'مرات', values: cols[1] }]} height={160} />
      </Section>
      <Section title="حجم التسميع">
        <KpiRow>
          <Kpi label="مرات التسميع" value={d.takes} prev={d.prev.takes} />
          <Kpi label="آيات كاملة" value={d.ayat} prev={d.prev.ayat} />
          <Kpi label="كلمات" value={d.words} />
          <Kpi label="المدة" text={minutes(d.sec)} />
          <Kpi label="كلمات توقف عندها" value={d.stops} hint={d.ayat ? `${n(Math.round((d.stops * 500) / d.ayat) / 10)} لكل ٥٠ آية` : undefined} />
          <Kpi label="تعذّر الاستماع" value={d.fails} />
        </KpiRow>
        <Note>التوقف يشمل أخطاء الطالب وأخطاء التطبيق معًا. لمعرفة أخطاء التطبيق افتح «تحسين التسميع الذكي».</Note>
      </Section>
    </View>
  );
}
