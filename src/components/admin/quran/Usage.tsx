/** الاستخدام: the memorization module by activity, passage, plan and companion; the mushaf and the reciters. */
import React from 'react';
import { View } from 'react-native';

import { useQuranOverview, useQuranReciters, useQuranSocial, useQuranUsage } from '@/hooks/useAdminQuran';

import { Bars, Col, DataTable, fillDays, Grid, Kpi, KpiRow, Lines, Loading, Note, Section, SuraMap, suraLabel, useQuranFilters } from './kit';
import { dayOfIso, KIND, makkahToday, minutes, n, pct, size, WHY } from './words';

const KINDS = ['new', 'review', 'test', 'random', 'quiz', 'prior', 'external', 'remove'] as const;
const UNIT: Record<string, string> = { ayat: 'بالآيات', pages: 'بالأوجه', lines: 'بالأسطر', hizb: 'بالأحزاب', juz: 'بالأجزاء', '?': 'غير محدد' };

export function Usage() {
  const f = useQuranFilters();
  const q = useQuranUsage(f.span);
  const o = useQuranOverview(f.span);
  const soc = useQuranSocial(f.span);
  const rc = useQuranReciters(f.span);
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const rec = (kind: string, more: Record<string, string | number> = {}) => () => f.open('/admin/quran/records', { kind, ...more });
  const seg = (s: string) => () => f.open('/admin/quran', { tab: 'students', seg: s });
  const from = f.span.from ? dayOfIso(f.span.from) : Math.min(makkahToday(), ...d.series.map((x) => x[0]));
  const { days, cols } = fillDays(d.series, from, dayOfIso(f.span.to!), 5);
  const map = Array.from({ length: 114 }, (_, i) => d.suras.find((x) => x[0] === i + 1));
  const feat = o.data?.feat;
  return (
    <View>
      <Section title="جلسات الحفظ والمراجعة والتسميع" hint="من سجلات المسجّلين. اضغط نوعًا لسجلاته جلسةً جلسة.">
        <DataTable
          cols={['النوع', 'جلسات', 'طلاب', 'متوسط المدة', 'آيات جديدة', 'آيات مُراجعة', 'تقدير الطلاب']}
          rows={KINDS.filter((k) => d.kinds[k]).map((k) => {
            const x = d.kinds[k];
            return [KIND[k], n(x.n), n(x.users), minutes(x.dur), n(x.nw), n(x.ks), x.self.some(Boolean) ? `بسهولة ${n(x.self[2])}، تعثّر ${n(x.self[1])}، احتاج النص ${n(x.self[0])}` : '—'];
          })}
          onRow={(i) => rec(KINDS.filter((k) => d.kinds[k])[i])()}
          widths={[130, 70, 60, 90, 90, 90, 220]}
        />
      </Section>
      <Section title="الجلسات يومًا بيوم" hint="عدد الجلسات المسجّلة في كل يوم">
        <Lines days={days} series={[{ name: 'حفظ', values: cols[0] }, { name: 'مراجعة', values: cols[1] }, { name: 'تسميع', values: cols[2] }]} />
      </Section>

      <Section title="السور" hint="كلما اشتد اللون كثرت الآيات التي حُفظت أو رُوجعت فيها في الفترة. اضغط سورة لجلساتها.">
        <SuraMap values={map.map((x) => (x ? x[1] + x[2] : 0))} onPress={(s) => rec('session', { sura: s })()}
          label={(s, v) => `${suraLabel(s)}: ${n(v)} آية${map[s - 1] ? `، ${n(map[s - 1]![3])} طالب` : ''}`} />
        <Bars rows={[...d.suras].sort((a, b) => b[1] + b[2] - (a[1] + a[2])).slice(0, 8).map((x) => ({
          key: String(x[0]), label: suraLabel(x[0]), value: x[1] + x[2], sub: `${n(x[1])} جديدة · ${n(x[3])} طالب`, onPress: rec('session', { sura: x[0] }),
        }))} unit={(v) => `${n(v)} آية`} />
      </Section>
      <Grid>
        <Col>
          <Section title="الأجزاء" hint="طلاب عملوا في كل جزء · وجلساته">
            <Bars rows={d.juz.filter((x) => x[2]).map((x) => ({ key: String(x[0]), label: `الجزء ${n(x[0])}`, value: x[1], sub: `${n(x[2])} جلسة`, onPress: rec('session', { juz: x[0] }) }))} />
          </Section>
        </Col>
        <Col>
          <Section title="الانتظام" hint="أيام بدأ فيها الطالب جلسة، في الفترة">
            <Bars rows={[
              { key: '1', label: 'يوم واحد', value: d.consistency.d1 },
              { key: '2', label: 'من يومين إلى ستة', value: d.consistency.d2_6 },
              { key: '7', label: 'سبعة أيام أو أكثر', value: d.consistency.d7 },
            ]} />
            <Note>{`متوسط الأيام: ${n(d.consistency.avg)} · من عادوا بعد انقطاع ٧ أيام: انظر «الطلاب».`}</Note>
          </Section>
          <Section title="الخطط والأهداف" hint="الحالية، كما على الخادم">
            {d.plans ? (
              <>
                <KpiRow>
                  <Kpi label="لهم ورد يومي" value={d.plans.wird} onPress={seg('plan')} />
                  <Kpi label="نشِطة (١٤ يومًا)" value={d.plans.active} />
                  <Kpi label="دورات سرد" value={d.plans.cycle} />
                  <Kpi label="أهداف" value={d.plans.goal} />
                </KpiRow>
                <Bars rows={Object.entries(d.plans.units ?? {}).map(([u, c]) => ({ key: u, label: `الحفظ ${UNIT[u] ?? u}`, value: c }))} />
                <Note>{`ورد اليوم في الفترة: أُتمّ ${n(d.wards.done)} من ${n(d.wards.n)} (${pct(d.wards.done, d.wards.n)})، وبُدئ ${n(d.wards.begun)}. «نشِطة»: لصاحبها جلسة في آخر ١٤ يومًا.`}</Note>
              </>
            ) : <Note>الزوار لا خطط لهم على الخادم.</Note>}
          </Section>
        </Col>
      </Grid>

      <Grid>
        <Col>
          <Section title="المصحف" hint="من فتح المصحف، والزوار محسوبون">
            <KpiRow>
              <Kpi label="قرّاء فريدون" value={o.data?.kpi.mushaf} prev={o.data?.prev.mushaf} onPress={seg('mushaf')} />
              <Kpi label="أيام قراءة" value={feat?.mushaf[1]} hint="مجموع (طالب × يوم)" />
            </KpiRow>
            <Note>لا تُسجَّل صفحات ولا سور ولا مدة قراءة المصحف، فلا تُعرض. وتسجيل الأيام بدأ في ١٨ ديسمبر ٢٠٢٦؛ وما قبله أول وآخر فتح لكل حساب فقط.</Note>
          </Section>
          <Section title="رفقاء القرآن والتسميع المباشر">
            {soc.data ? (
              <>
                <KpiRow>
                  <Kpi label="رفقة قائمة" value={soc.data.companions.on} />
                  <Kpi label="طلبات رفقة في الفترة" value={soc.data.companions.asked} hint={`قُبل ${pct(soc.data.companions.accepted, soc.data.companions.asked)}`} />
                  <Kpi label="أهداف مشتركة قائمة" value={soc.data.goals.on} hint={`أُنجز ${n(soc.data.goals.done)} في الفترة`} />
                  <Kpi label="جلسات تسميع مباشر" value={soc.data.pairs.met} onPress={rec('pair')} hint={`متوسطها ${minutes(soc.data.pairs.avg_sec)}`} />
                </KpiRow>
                <Bars rows={Object.entries(soc.data.pairs.why ?? {}).map(([w, c]) => ({ key: w, label: WHY[w] ?? w, value: c, onPress: w === '?' ? undefined : rec('pair', { why: w }) }))} />
                <Note>{`طلبات تسميع: ${n(soc.data.pairs.asked)} (الآن ${n(soc.data.pairs.now)}، بموعد ${n(soc.data.pairs.timed)}) · اكتمل ${n(soc.data.pairs.done)} · رُفض ${n(soc.data.pairs.declined)}. سبب الانتهاء يُسجَّل من الآن.`}</Note>
              </>
            ) : <Loading q={soc} />}
          </Section>
        </Col>
        <Col>
          <Section title="القرّاء" hint="الاستماع والتنزيل في الفترة">
            {rc.data ? (
              <DataTable
                cols={['القارئ', 'مستمعون', 'مدة الاستماع', 'ملفات', 'حجمها', 'أخطاء']}
                rows={Object.entries(rc.data.use).sort((a, b) => b[1].sec - a[1].sec).map(([id, u]) => [id, n(u.users), minutes(u.sec), n(u.dl), size(u.kb), n(u.err)])}
                widths={[120, 70, 100, 60, 80, 60]}
              />
            ) : <Loading q={rc} />}
            <Note>تسجيل الاستماع يبدأ مع الإصدار القادم من التطبيق. التسجيلات الشخصية للطلاب لا تُرفع أبدًا.</Note>
          </Section>
        </Col>
      </Grid>
    </View>
  );
}
