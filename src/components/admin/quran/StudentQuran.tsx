/**
 * The «القرآن الكريم» tab of a student's admin profile: what they recorded, read-only.
 * Never their notes, recordings, companion messages or saved summaries. What a student
 * records about their memorization is their own estimate, and an exam is an activity.
 */
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useQuranStudent } from '@/hooks/useAdminQuran';
import { arDateTime } from '@/lib/format';

import { Bars, Col, DataTable, Empty, Grid, Kpi, KpiRow, Lines, Loading, Note, Section, SuraMap, suraAyat, suraLabel } from './kit';
import { dayText, examTitle, KIND, minutes, n, PAIR_ST, passageOf, pct, pctOf, SELF, shapeName, WHY } from './words';

const FEAT = [['mushaf', 'المصحف'], ['opened', 'فتح الحفظ'], ['started', 'بدء جلسة'], ['done', 'إتمام جلسة'], ['exam', 'اختبار'], ['listen', 'استماع'], ['pair', 'تسميع مباشر']] as const;
const UNIT: Record<string, string> = { ayat: 'آيات', pages: 'أوجه', lines: 'أسطر', hizb: 'أحزاب', juz: 'أجزاء' };

export function StudentQuran({ id }: { id: string }) {
  const router = useRouter();
  const q = useQuranStudent(id);
  const d = q.data;
  if (!d) return <Loading q={q} />;
  const records = (kind: string) => () => router.push(`/admin/quran/records?kind=${kind}&user=${id}&r=all` as never);
  const weeks = d.weeks.map((w) => w[0] * 7 - 4);
  const nw = (d.plan.wird?.nw ?? null) as { on?: boolean; amt?: number; unit?: string } | null;
  const worst = Object.entries(d.exams.shapes).filter(([, [c]]) => c >= 3).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0]).slice(0, 3);
  return (
    <View>
      <KpiRow>
        <Kpi label="أول نشاط قرآني" text={dayText(d.first)} />
        <Kpi label="آخر نشاط" text={dayText(d.last)} />
        <Kpi label="أيام النشاط" value={d.days} hint={`منها ${n(d.days30)} في آخر ٣٠ يومًا`} />
        <Kpi label="أيام قراءة المصحف" value={d.readDays} hint={d.mushaf ? `أول فتح ${arDateTime(d.mushaf.first)}` : undefined} />
      </KpiRow>

      <Grid>
        <Col>
          <Section title="الحفظ كما سجّله" hint="جديد ومحفوظ سابق، ناقص ما أزاله. تقدير الطالب لنفسه، لا شهادة إتقان.">
            <KpiRow>
              <Kpi label="آيات" value={d.kept.ayat} hint={`${pct(d.kept.ayat, 6236)} من القرآن`} />
              <Kpi label="أوجه (تقريبًا)" value={d.kept.pages} />
              <Kpi label="سور كاملة" value={d.kept.suras} />
              <Kpi label="أجزاء كاملة" value={d.kept.juz} />
            </KpiRow>
            <SuraMap share values={d.kept.map} label={(s, v) => `${suraLabel(s)}: ${n(v)} من ${n(suraAyat(s))} آية`}
              onPress={(s) => router.push(`/admin/quran/records?kind=session&user=${id}&sura=${s}&r=all` as never)} />
            <Note>كلما اشتد اللون زاد المحفوظ من السورة. اضغط سورة لجلساته فيها.</Note>
          </Section>
        </Col>
        <Col>
          <Section title="كل أسبوع" hint="آخر ستة أشهر">
            {weeks.length ? (
              <Lines days={weeks} series={[{ name: 'آيات جديدة', values: d.weeks.map((w) => w[2] ?? 0) }, { name: 'آيات مُراجعة', values: d.weeks.map((w) => w[3] ?? 0) }]} height={150} />
            ) : <Empty t="لا جلسات في هذه المدة." />}
          </Section>
          <Section title="آخر استعمال لكل ميزة">
            <DataTable cols={['الميزة', 'آخر يوم']} rows={FEAT.map(([k, l]) => [l, dayText(d.lastBy[k])])} widths={[160, 140]} />
          </Section>
        </Col>
      </Grid>

      <Grid>
        <Col>
          <Section title="السجل" hint="عدد الجلسات ومتوسط مدتها. اضغط نوعًا لسجلاته.">
            <Bars rows={Object.entries(d.counts).map(([k, [c, dur]]) => ({ key: k, label: KIND[k] ?? k, value: c, sub: dur ? `متوسط ${minutes(dur)}` : undefined, onPress: records(k) }))} />
          </Section>
          <Section title="الخطة والأهداف">
            {d.plan.wird ? (
              <Txt size={13} color={colors.textInk}>{nw?.on ? `الورد اليومي: حفظ ${n(nw.amt)} ${UNIT[nw.unit ?? ''] ?? ''}` : 'ورد يومي للمراجعة فقط'}</Txt>
            ) : <Txt size={13} color={colors.textMuted}>لا خطة حفظ.</Txt>}
            {d.plan.cycles.map((c, i) => (
              <Txt key={i} size={12.5} color={colors.textSlate}>{`${c.name || 'دورة'}: ${c.mode === 'days' ? `في ${n(c.days)} يومًا` : `${n(c.amt)} ${UNIT[c.unit] ?? c.unit} يوميًا`}${c.paused ? ' · موقوفة' : ''}`}</Txt>
            ))}
            <Note>{`أهداف شخصية: ${n(d.plan.goals)}. ورد آخر يوم سجّله: ${d.plan.ward ? `${dayText(d.plan.ward.day)} — ${['لم يبدأ', 'بدأه', 'أتمّه'][d.plan.ward.st]}` : '—'}.`}</Note>
          </Section>
        </Col>
        <Col>
          <Section title="الاختبارات" hint={`${n(d.exams.n)} محاولة · متوسط ${pctOf(d.exams.avg)} · مدة ${minutes(d.exams.dur)}`}
            right={<Link t="كلها" onPress={records('quiz')} />}>
            <DataTable cols={['الاختبار', 'اليوم', 'النتيجة', 'المدة']}
              rows={d.exams.recent.map((x) => [examTitle(x.m, x.t), dayText(x.day), `${n(x.ok)} من ${n(x.out ? x.n : x.a)}${x.idk ? ` · «لا أعرف» ${n(x.idk)}` : ''}`, `${minutes(x.dur)}${x.out ? '، انتهى الوقت' : ''}`])}
              widths={[150, 100, 130, 100]} />
            <Bars rows={Object.entries(d.exams.shapes).map(([k, [c, ok]]) => ({ key: k, label: shapeName(k), value: c ? Math.round((ok / c) * 100) : 0, sub: `${n(c)} سؤال` }))} unit={(v) => pctOf(v)} />
            {worst.length ? <Note>{`أكثر ما يخطئ فيه: ${worst.map(([k]) => shapeName(k)).join('، ')}.`}</Note> : null}
            {d.exams.months.length > 1 ? (
              <DataTable cols={['الشهر', 'محاولات', 'متوسط']} rows={d.exams.months.map(([m, c, a]) => [m, n(c), pctOf(a)])} widths={[120, 80, 80]} />
            ) : null}
          </Section>
        </Col>
      </Grid>

      <Grid>
        <Col>
          <Section title="التسميع" hint="تسميع شخصي ومواضع عشوائية، دون أي تسجيل صوتي" right={<Link t="كله" onPress={records('test')} />}>
            <DataTable cols={['النوع', 'الموضع', 'اليوم', 'المدة', 'تقديره']}
              rows={d.recite.map((r) => [KIND[r.kind], r.kind === 'random' ? `${n(r.n)} مواضع` : passageOf(r.ks, r.pr), dayText(r.day), minutes(r.dur), SELF[r.self ?? 0]])}
              widths={[100, 200, 100, 70, 120]} />
          </Section>
        </Col>
        <Col>
          <Section title="رفيق القرآن والتسميع المباشر" hint={d.companion ? `${d.companion.st === 'on' ? 'رفيقه' : 'طلب رفقة مع'} ${d.companion.mate}` : 'لا رفيق الآن'}>
            <DataTable cols={['مع', 'الحالة', 'اليوم', 'المدة', 'كيف انتهت']}
              rows={d.pairs.map((p) => [`${p.mate}${p.mine ? ' (طلبها)' : ''}`, PAIR_ST[p.st] ?? p.st, p.day != null ? dayText(p.day) : arDateTime(p.at), minutes(p.sec), p.why ? WHY[p.why] ?? p.why : '—'])}
              widths={[140, 90, 110, 70, 110]} />
            {Object.keys(d.audio).length ? (
              <Note>{`استمع: ${Object.entries(d.audio).map(([r, [sec, dl]]) => `${r} ${minutes(sec)}${dl ? `، ${n(dl)} ملف` : ''}`).join(' · ')}`}</Note>
            ) : null}
          </Section>
        </Col>
      </Grid>
      <Note>لا تُعرض ملاحظاته الخاصة ولا تسجيلاته ولا رسائله مع رفيقه.</Note>
    </View>
  );
}
function Link({ t, onPress }: { t: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceInset }}>
      <Txt size={11.5} color={colors.primaryTeal}>{t}</Txt>
    </Pressable>
  );
}
