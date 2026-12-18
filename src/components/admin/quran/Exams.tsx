/**
 * الاختبارات: the Quran exams (not the lectures' quizzes), and the content they come from.
 * Questions are made on the phone from the approved text; nothing of it is stored or edited
 * here. An admin may only withdraw a ready-made exam or a pair of similar ayat, and note its review.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';
import { colors, radius } from '@/constants/theme';
import type { ContentRow } from '@/api/adminQuran';
import { READY, readyName } from '@/hifz/data/exams';
import { PAIRS, REVIEW_NOTE } from '@/hifz/data/similar';
import { pairKey } from '@/hifz/engine/similar';
import exams from '@/hifz/data/exams.json';
import similar from '@/hifz/data/similar.json';
import { useQuranContent, useQuranExams, useSetQuranContent } from '@/hooks/useAdminQuran';
import { arDateTime } from '@/lib/format';

import { Bars, Col, DataTable, fillDays, Grid, Kpi, KpiRow, Lines, Loading, Note, Pager, Pills, Section, SuraMap, suraLabel, useQuranFilters } from './kit';
import { ayahName, dayOfIso, examTitle, LEVEL, makkahToday, minutes, MODE, MODE_GROUP, n, pct, pctOf, shapeName } from './words';

const GROUPS = [['', 'كل الأنواع'], ['fixed', 'الثابتة'], ['dynamic', 'الديناميكية'], ['personal', 'المخصصة']] as const;
const REVIEW: Record<ContentRow['review'], string> = { new: 'لم يُراجع', ok: 'رُوجع', fix: 'يحتاج تصحيحًا' };

export function Exams() {
  const f = useQuranFilters();
  const mode = f.raw.mode;
  const q = useQuranExams(f.span, mode);
  const d = q.data;
  const rec = (more: Record<string, string | number | undefined> = {}) => () => f.open('/admin/quran/records', { kind: 'quiz', mode, ...more });
  return (
    <View>
      <View style={{ marginBottom: 12, gap: 8 }}>
        <Pills small items={[['', 'كل الأوضاع'], ...Object.entries(MODE)] as [string, string][]} value={mode ?? ''} onPick={(m) => f.set({ mode: m || undefined })} />
      </View>
      {!d ? <Loading q={q} /> : (
        <>
          <KpiRow>
            <Kpi big label="محاولات" value={d.kpi.n} onPress={rec()} />
            <Kpi big label="طلاب" value={d.kpi.users} onPress={() => f.open('/admin/quran', { tab: 'students', seg: 'exam' })} />
            <Kpi big label="متوسط النتيجة" text={pctOf(d.kpi.avg)} />
            <Kpi big label="أُكملت" value={d.kpi.complete} hint={`${pct(d.kpi.complete, d.kpi.n)} من المحاولات`} />
            <Kpi big label="تُركت قبل نهايتها" value={d.kpi.partial} hint={`وانتهى وقت ${n(d.kpi.out)}`} />
          </KpiRow>
          <KpiRow>
            <Kpi label="صحيحة" value={d.kpi.ok} />
            <Kpi label="خاطئة" value={d.kpi.bad} />
            <Kpi label="«لا أعرف»" value={d.kpi.idk} />
            <Kpi label="لم يُجب عنها" value={d.kpi.none} />
            <Kpi label="بوقت محدد" value={d.kpi.timed} onPress={rec({ timed: '1' })} hint={`متوسط ${minutes(d.kpi.dur_timed)}`} />
            <Kpi label="بلا وقت" value={d.kpi.untimed} onPress={rec({ timed: '0' })} hint={`متوسط ${minutes(d.kpi.dur_untimed)}`} />
          </KpiRow>
          <Section title="المحاولات يومًا بيوم">
            <ExamSeries rows={d.series} from={f.span.from} to={f.span.to!} />
          </Section>
          <Grid>
            <Col>
              <Section title="حسب الوضع" hint="الثابتة: الجاهزة · الديناميكية: الجديد والمتشابهات · المخصصة: يناسبك والأخطاء">
                <Bars rows={Object.entries(d.modes).map(([m, x]) => ({ key: m, label: MODE[m] ?? m, value: x.n, sub: `متوسط ${pctOf(x.avg)} · ${GROUPS.find(([g]) => g === MODE_GROUP[m])?.[1] ?? ''}`, onPress: () => f.set({ mode: m }) }))} />
                <Note>{`إعادة الأخطاء: ${n(d.retry.n)} محاولة، متوسطها ${pctOf(d.retry.avg)}.`}</Note>
              </Section>
              <Section title="حسب الصعوبة" hint="تُسجَّل من الإصدار القادم">
                <Bars rows={Object.entries(d.levels).map(([lv, [c, a]]) => ({ key: lv, label: LEVEL[lv] ?? lv, value: c, sub: `متوسط ${pctOf(a)}` }))} />
              </Section>
            </Col>
            <Col>
              <Section title="حسب نوع السؤال" hint="نسبة الإجابات الصحيحة من كل نوع">
                <Bars rows={Object.entries(d.shapes).sort((a, b) => b[1][0] - a[1][0]).map(([k, [c, ok, idk]]) => ({ key: k, label: shapeName(k), value: c ? Math.round((ok / c) * 100) : 0, sub: `${n(c)} سؤال · «لا أعرف» ${n(idk)}` }))} unit={(v) => pctOf(v)} />
              </Section>
              <Section title="الاختبارات الجاهزة">
                <Bars rows={Object.entries(d.ready).sort((a, b) => b[1][0] - a[1][0]).slice(0, 10).map(([t, [c, a]]) => ({ key: t, label: examTitle('ready', t), value: c, sub: `متوسط ${pctOf(a)}`, onPress: rec({ mode: 'ready' }) }))} />
              </Section>
            </Col>
          </Grid>
          <Grid>
            <Col>
              <Section title="أكثر الأسئلة خطأً" hint="السؤال بموضعه في المصحف">
                <DataTable cols={['الموضع', 'النوع', 'طُرح', 'أخطأ']} rows={d.worst.map(([sh, g, , c, bad]) => [ayahName(g), shapeName(sh), n(c), `${n(bad)} (${pct(bad, c)})`])} widths={[160, 130, 50, 90]} />
              </Section>
            </Col>
            <Col>
              <Section title="أكثر المتشابهات التباسًا">
                <DataTable cols={['الموضعان', 'طُرح', 'أخطأ']} rows={d.similar.map(([a, b, c, bad]) => [`${ayahName(a)} · ${ayahName(b)}`, n(c), `${n(bad)} (${pct(bad, c)})`])} widths={[240, 50, 90]} />
              </Section>
            </Col>
          </Grid>
          <Section title="النتيجة حسب السورة" hint="كلما اشتد اللون كثرت الأسئلة؛ والنسبة في التسمية. اضغط سورة لمحاولاتها.">
            <SuraMap values={Array.from({ length: 114 }, (_, i) => d.suras.find((x) => x[0] === i + 1)?.[1] ?? 0)} onPress={(s) => rec({ sura: s })()}
              label={(s, v) => { const x = d.suras.find((y) => y[0] === s); return `${suraLabel(s)}: ${n(v)} سؤال${x ? `، صحيح ${pct(x[2], x[1])}` : ''}`; }} />
            <Bars rows={d.juz.map(([j, c, ok]) => ({ key: String(j), label: `الجزء ${n(j)}`, value: c ? Math.round((ok / c) * 100) : 0, sub: `${n(c)} سؤال`, onPress: rec({ juz: j }) }))} unit={(v) => pctOf(v)} />
          </Section>
        </>
      )}
      <ContentManager />
      <Note>الاختبار نشاط للطالب: لا يغيّر محفوظه ولا قوته، ونتيجته ليست شهادة إتقان.</Note>
    </View>
  );
}

function ExamSeries({ rows, from, to }: { rows: [number, number, number | null][]; from?: string; to: string }) {
  const lo = from ? dayOfIso(from) : Math.min(makkahToday(), ...rows.map((x) => x[0]));
  const { days, cols } = fillDays(rows.map((r) => [r[0], r[1]] as const), lo, dayOfIso(to), 1);
  return <Lines days={days} series={[{ name: 'محاولات', values: cols[0] }]} height={150} />;
}

// ── Content ─────────────────────────────────────────────────────────────────
function ContentManager() {
  const c = useQuranContent();
  const set = useSetQuranContent();
  const [kind, setKind] = useState<'exam' | 'similar'>('exam');
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const by = useMemo(() => new Map((c.data?.rows ?? []).map((r) => [`${r.kind}:${r.key}`, r])), [c.data]);
  const items = useMemo(() => {
    const L = kind === 'exam'
      ? READY.map((x) => ({ key: x.id, name: readyName(x), sub: `${n(x.q.length)} سؤال` }))
      : PAIRS.map((p) => ({ key: pairKey(p), name: `${ayahName(p[0])} · ${ayahName(p[1])}`, sub: '' }));
    const t = text.trim();
    return t ? L.filter((x) => x.name.includes(t)) : L;
  }, [kind, text]);
  const shown = items.slice(page * 20, page * 20 + 20);
  const save = (key: string, change: Partial<Pick<ContentRow, 'off' | 'review' | 'note'>>) => {
    const was = by.get(`${kind}:${key}`);
    set.mutate({ kind, key, off: change.off ?? was?.off ?? false, review: change.review ?? was?.review ?? 'new', note: change.note ?? was?.note ?? null });
  };
  return (
    <Section title="إدارة الاختبارات الجاهزة والمتشابهات"
      hint={kind === 'exam' ? `الإصدار ${n(exams.v)} · مبنية من نص المصحف المعتمد · ${n(READY.length)} اختبارًا` : `الإصدار ${n(similar.v)} · ${similar.source} · ${REVIEW_NOTE}`}>
      <Pills items={[['exam', 'الاختبارات الجاهزة'], ['similar', 'أزواج المتشابهات']] as const} value={kind} onPick={(k) => { setKind(k); setPage(0); setText(''); }} />
      <TextInput value={text} onChangeText={(t) => { setText(t); setPage(0); }} placeholder={kind === 'exam' ? 'ابحث باسم السورة أو الجزء' : 'ابحث باسم السورة'}
        style={{ paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.borderSand, borderRadius: radius.input, backgroundColor: colors.surfaceWhite }} />
      {!c.data ? <Loading q={c} /> : (
        <View style={{ gap: 6 }}>
          {shown.map((x) => {
            const r = by.get(`${kind}:${x.key}`);
            return (
              <View key={x.key} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.borderHair }}>
                <View style={{ flexGrow: 1, flexBasis: 220 }}>
                  <Txt size={13} color={r?.off ? colors.textGhost : colors.textInk} style={r?.off ? { textDecorationLine: 'line-through' } : undefined}>{x.name}</Txt>
                  <Txt size={10.5} color={colors.textGhost}>{[x.sub, r ? `${REVIEW[r.review]} · ${r.who} · ${arDateTime(r.at)}` : '', r?.note ?? ''].filter(Boolean).join(' · ')}</Txt>
                </View>
                <Pills small items={Object.entries(REVIEW) as [ContentRow['review'], string][]} value={r?.review ?? 'new'} onPick={(review) => save(x.key, { review })} />
                <Pressable onPress={() => save(x.key, { off: !r?.off })} disabled={set.isPending} accessibilityRole="button"
                  style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: r?.off ? colors.primaryTeal : colors.surfaceInset }}>
                  <Txt size={12} color={r?.off ? colors.onTealPrimary : colors.textSlate}>{r?.off ? 'أعِده' : 'اسحبه'}</Txt>
                </Pressable>
              </View>
            );
          })}
          <Pager page={page} total={items.length} size={20} onPage={setPage} />
        </View>
      )}
      {set.isError ? <Txt size={12} color={colors.stateDanger}>تعذّر الحفظ.</Txt> : null}
      <Note>المسحوب لا يُعرض للطلاب ولا تُبنى منه أسئلة، ويصل إلى الهواتف عند فتح التطبيق دون تحديث. نص الآيات لا يُعدَّل من هنا: التصحيح يكون في بيانات التطبيق برفع رقم الإصدار. كل تغيير مسجّل باسم من قام به.</Note>
      {c.data?.log.length ? (
        <DataTable cols={['التغيير', 'بواسطة', 'الوقت']} rows={c.data.log.slice(0, 8).map((l) => [`${l.x.kind === 'exam' ? 'اختبار' : 'متشابهات'} ${String(l.x.key)}: ${l.x.off ? 'سُحب' : 'متاح'} · ${REVIEW[(l.x.review as ContentRow['review']) ?? 'new']}`, l.who, arDateTime(l.at)])} widths={[260, 120, 140]} />
      ) : null}
    </Section>
  );
}
