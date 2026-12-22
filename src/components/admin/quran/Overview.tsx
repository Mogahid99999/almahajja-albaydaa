/** نظرة عامة: who used the Quran in the period, against the period before, and where to look next. */
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { Txt } from '@/components/ui';
import { colors } from '@/constants/theme';
import { useQuranOverview } from '@/hooks/useAdminQuran';
import { arDateTime } from '@/lib/format';

import { Bars, Col, DataTable, fillDays, Funnel, Grid, Kpi, KpiRow, Lines, Loading, Note, Section, useQuranFilters } from './kit';
import { dayOfIso, dayText, KIND, makkahToday, minutes, n, pct } from './words';

export function Overview() {
  const f = useQuranFilters();
  const router = useRouter();
  const q = useQuranOverview(f.span);
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const k = d.kpi;
  // «منذ الإطلاق» has no period before it.
  const p: Partial<typeof d.prev> = f.params.r === 'all' ? {} : d.prev;
  const seg = (s: string) => () => f.open('/admin/quran', { tab: 'students', seg: s });
  const rec = (kind: string) => () => f.open('/admin/quran/records', { kind });
  const from = f.span.from ? dayOfIso(f.span.from) : Math.min(makkahToday(), ...d.series.map((x) => x[0]));
  const { days, cols } = fillDays(d.series, from, dayOfIso(f.span.to!), 4);
  const guestOnly = f.span.who === 'guest';
  return (
    <View>
      <KpiRow>
        <Kpi big label="مستخدمو القرآن (فريدون)" value={k.users} prev={p.users} onPress={seg('all')} hint={`منهم ${n(k.guests)} زائر`} />
        <Kpi big label="مستخدمو المصحف" value={k.mushaf} prev={p.mushaf} onPress={seg('mushaf')} />
        <Kpi big label="مستخدمو الحفظ" value={k.hifz} prev={p.hifz} onPress={seg('hifz')} hint={`و${n(k.both)} استعملوا الاثنين`} />
        <Kpi big label="جلسات مكتملة" value={k.sessions} prev={p.sessions} onPress={rec('session')} hint={guestOnly ? 'سجلات الزوار تبقى على هواتفهم' : 'للمسجّلين'} />
        <Kpi big label="اختبارات منجزة" value={k.exams} prev={p.exams} onPress={() => f.open('/admin/quran', { tab: 'exams' })} />
      </KpiRow>
      <KpiRow>
        <Kpi label="نشطون اليوم" value={d.active.dau} />
        <Kpi label="نشطون في ٧ أيام" value={d.active.wau} />
        <Kpi label="نشطون في ٣٠ يومًا" value={d.active.mau} />
        <Kpi label="جدد في الفترة" value={k.new} prev={p.new} hint="أول استعمال في هذه الفترة" />
        <Kpi label="عائدون" value={k.back} prev={p.back} hint="استعملوه قبل الفترة وفيها" />
      </KpiRow>

      <Section title="الاستخدام يومًا بيوم" hint={`مستخدمون فريدون في كل يوم · ${f.label}. اضغط يومًا لترى طلابه.`}>
        <Lines days={days} series={[{ name: 'المصحف', values: cols[1] }, { name: 'الحفظ', values: cols[2] }, { name: 'أتمّوا جلسة', values: cols[3] }]}
          onDay={(day) => f.open('/admin/quran', { tab: 'students', seg: 'all', r: 'custom', from: isoDay(day), to: isoDay(day) })} />
      </Section>

      <Grid>
        <Col>
          <Section title="من الفتح إلى العودة" hint="مستخدمو الحفظ في الفترة. «عاد» = أتمّ جلسة واستعمله في يومين أو أكثر.">
            <Funnel steps={[
              { label: 'فتح الحفظ', value: d.funnel.opened, onPress: seg('hifz') },
              { label: 'بدأ جلسة', value: d.funnel.started, onPress: seg('started') },
              { label: 'أتمّ جلسة', value: d.funnel.done, onPress: seg('done') },
              { label: 'عاد إليه', value: d.funnel.back, onPress: seg('done') },
            ]} />
            <Note>{`فتح ولم يبدأ: ${n(d.funnel.opened - d.funnel.started)} · بدأ ولم يُتمّ: ${n(d.funnel.started - d.funnel.done)}`}</Note>
          </Section>
        </Col>
        <Col>
          <Section title="توزيع الميزات" hint="مستخدمون فريدون · وأيام الاستعمال بجانب كل ميزة">
            <Bars rows={[
              ['mushaf', 'قراءة المصحف', 'mushaf'], ['opened', 'فتح الحفظ', 'hifz'], ['started', 'بدء جلسة', 'started'], ['done', 'إتمام جلسة', 'done'],
              ['exam', 'الاختبارات', 'exam'], ['listen', 'الاستماع للقراء', 'listen'], ['pair', 'التسميع المباشر', 'pair'],
            ].map(([key, label, s]) => ({ key, label, value: d.feat[key as keyof typeof d.feat][0], sub: `${n(d.feat[key as keyof typeof d.feat][1])} يوم استعمال`, onPress: seg(s) }))} />
          </Section>
        </Col>
      </Grid>

      <Grid>
        <Col>
          <Section title="ما سُجِّل في الحفظ" hint="من سجلات المسجّلين المتزامنة">
            <Bars rows={[
              { key: 'memo', label: 'جلسات حفظ', value: k.memo, onPress: rec('new') },
              { key: 'revs', label: 'جلسات مراجعة', value: k.revs, onPress: rec('review') },
              { key: 'tests', label: 'جلسات تسميع', value: k.tests, onPress: rec('test') },
              { key: 'random', label: 'مواضع عشوائية', value: k.random, onPress: rec('random') },
              { key: 'pairs', label: 'تسميع مباشر مع رفيق', value: k.pairs, sub: `${minutes(k.pair_min * 60)} إجمالًا`, onPress: rec('pair') },
            ]} />
            <Note>{`آيات حُفظت (كما سجّلها الطلاب): ${n(k.nw)} · آيات رُوجعت أو سُمّعت: ${n(k.ks)}. ما يسجّله الطالب بنفسه ليس شهادة إتقان.`}</Note>
          </Section>
        </Col>
        <Col>
          <Section title="آخر النشاط" hint="المسجّلون فقط. اضغط للملف القرآني للطالب.">
            <DataTable
              cols={['الطالب', 'النشاط', 'اليوم', 'المدة']}
              rows={d.recent.map((r) => [r.name, KIND[r.kind] ?? r.kind, dayText(r.day), minutes(r.dur)])}
              onRow={(i) => router.push(`/admin/user/${d.recent[i].user}?tab=quran` as never)}
              widths={[140, 100, 110, 70]}
            />
          </Section>
        </Col>
      </Grid>
      <Txt size={11} color={colors.textGhost}>
        {`الأيام بتوقيت هاتف الطالب. الزوار يُحسبون في الأعداد فقط، ولا يُرفع شيء من سجلهم. آخر مزامنة وصلت: ${d.fresh.last ? arDateTime(d.fresh.last) : '—'} · حُدِّث ${arDateTime(d.fresh.now)}. `}
        {`نسبة من أتمّ جلسة من مستخدمي الحفظ: ${pct(k.done, k.hifz)}.`}
      </Txt>
    </View>
  );
}
const isoDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
