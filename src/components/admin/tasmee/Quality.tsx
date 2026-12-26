/** الدقة: how often the app stops, how often the student says it was wrong, where, and on which phones. */
import React from 'react';
import { View } from 'react-native';

import type { ComplaintWhy } from '@/api/tasmeeAi';
import { Bars, Col, DataTable, Empty, fillDays, Grid, Kpi, KpiRow, Lines, Loading, Note, Section, useQuranFilters } from '@/components/admin/quran/kit';
import { ayahName, dayOfIso, makkahToday, n, size } from '@/components/admin/quran/words';
import { Txt } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useSmartQuality } from '@/hooks/useAdminTasmee';

import { per50, WHY } from './words';

/** Not more than about one wrong stop in fifty ayat read right: the bar set before the feature is opened to everyone. */
const BAR = 1;
const SLOW_MS = 1000;

export function Quality({ onWord }: { onWord: () => void }) {
  const f = useQuranFilters();
  const q = useSmartQuality(f.span);
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const wrong = d.why.right ?? 0;
  const lo = f.span.from ? dayOfIso(f.span.from) : Math.min(makkahToday(), ...d.series.map((x) => x[0]));
  const { days, cols } = fillDays(d.series, lo, dayOfIso(f.span.to!), 3);
  const kinds = (Object.keys(WHY) as ComplaintWhy[]).map((k) => ({ key: k, label: WHY[k], value: d.why[k] ?? 0 })).filter((k) => k.value).sort((a, b) => b.value - a.value);
  const over = d.ayat > 0 && (wrong * 50) / d.ayat > BAR;
  return (
    <View>
      <Section title="هل يخطئ التطبيق؟" hint="ممن وافق على المشاركة فقط">
        <KpiRow>
          <Kpi label="قال الطالب: قرأتها صحيحة، لكل ٥٠ آية" text={per50(wrong, d.ayat)} hint={`${n(wrong)} بلاغ في ${n(d.ayat)} آية`} big />
          <Kpi label="كل الوقفات لكل ٥٠ آية" text={per50(d.stops, d.ayat)} hint={`${n(d.stops)} وقفة، منها أخطاء الطلاب`} />
          <Kpi label="بلاغات عن خطأ لم ينتبه له" value={d.why.missed ?? 0} />
          <Kpi label="كل البلاغات" value={kinds.reduce((s, k) => s + k.value, 0)} />
        </KpiRow>
        {over ? <Txt size={12.5} color={colors.stateDanger}>⚠ أكثر من مرة لكل ٥٠ آية، وهو الحد الذي وُضع قبل فتح الميزة للجميع.</Txt> : null}
        <Note>{`«${WHY.right}» قول الطالب، وقد يكون هو المخطئ. راجع البلاغ ثم صنّفه، وما صُنّف «خطأ من القارئ» لا يدخل في قائمة الكلمات أدناه.`}</Note>
        <Lines days={days} series={[{ name: 'آيات', values: cols[0] }, { name: 'وقفات', values: cols[1] }, { name: 'بلاغات قراءة صحيحة', values: cols[2] }]} height={160} />
      </Section>
      <Grid>
        <Col>
          <Section title="أنواع البلاغات"><Bars rows={kinds} /></Section>
          <Section title="كلمات اشتكى منها الطلاب" hint="الأكثر جوالات أولًا. المس كلمة لفتح البلاغات.">
            {d.worst.length ? <DataTable cols={['الكلمة', 'الموضع', 'جوالات', 'بلاغات']} rows={d.worst.map((x) => [x.word ?? '—', ayahName(x.g), n(x.who), n(x.n)])} onRow={onWord} widths={[110, 150, 70, 70]} /> : <Empty />}
          </Section>
        </Col>
        <Col>
          <Section title="الجوالات" hint={`التأخر: الزمن بين نطق الكلمة وظهورها. الأحمر فوق ${n(SLOW_MS)} م.ث`}>
            {d.phones.length ? (
              <DataTable cols={['الطراز', 'جوالات', 'مرات', 'التأخر', 'تعذّر', 'بلاغات']} widths={[120, 65, 60, 90, 60, 65]}
                rows={d.phones.map((x) => [x.model, n(x.installs), n(x.takes), <Txt key="l" size={12} color={(x.late ?? 0) > SLOW_MS ? colors.stateDanger : colors.textSlate}>{x.late === null ? '—' : `${n(x.late)} م.ث`}</Txt>, n(x.fails), n(x.wrong)])} />
            ) : <Empty />}
          </Section>
          <Section title="ما وصل">
            <KpiRow>
              <Kpi label="جوالات تشارك" value={d.installs} />
              <Kpi label="تقارير تسميع" value={d.takes} />
              <Kpi label="حجمها كلها" text={size(d.size / 1024)} hint="لا يُحذف منها شيء" />
            </KpiRow>
          </Section>
        </Col>
      </Grid>
    </View>
  );
}
