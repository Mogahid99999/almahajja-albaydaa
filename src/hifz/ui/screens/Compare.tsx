/**
 * The weekly comparison: three separate orders, no names; and the challenges,
 * which are the student's own and are counted on this phone alone.
 */
import { useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { newId, type HifzEvent } from '../../engine/events';
import { challengeNow, newFaces, planWeekdays, regularity, reviewFaces, targetMax, weekStart, type Challenge, type TargetKind } from '../../engine/metrics';
import { challengesOf, offers, progressText, spanText, targetText } from '../../model/targets';
import { toggleDay } from '../../model/wird';
import { ar, dayDate, nDays, nDaysNom, when } from '../../model/words';
import { actWithUndo, act, say, setDoc, setPrefs, useHifz } from '../../store';
import { doSocial, weekdaysOf } from '../../social';
import type { Cat, Compare as Cmp, CompareWeek } from '../../social/types';
import { halves } from '../../social/words';
import { useHifzSync } from '../../sync';
import { leave, to } from '../go';
import { Bar, Btn, C, Card, DayPick, Dot, Empty, Fold, H3, Head, IconBtn, Line, Link, Mut, P, Page, Seg, Sheet, useBack, useFolds, type Icon } from '../kit';
import { TargetEdit, tidy, type Draft } from '../TargetEdit';
import { Offline, useTogether } from './Together';

const CATS: Record<Cat, { t: string; did: string; how: string }> = {
  nw: { t: 'الحفظ الجديد', did: 'حفظت', how: 'يُحسب بالأوجه، وكل آية مرة واحدة. ما أضفته إلى خريطتك من محفوظك السابق لا يُحسب، ولا إعادة حفظ ما حفظته.' },
  rv: { t: 'المراجعة', did: 'راجعت', how: 'يُحسب بالأوجه. تكرار الآية في اليوم نفسه يُحسب مرة، وكذلك إن طلبها الورد ودورة معًا. ومراجعتها في يوم آخر تُحسب.' },
  reg: { t: 'المداومة', did: 'التزمت', how: 'نسبة أيامك التي سجّلت فيها حفظًا أو مراجعة، من أيام خطتك. أيام الراحة خارج الحساب، واليوم لا يُحسب عليك قبل أن ينتهي.' },
};
const HUMAN = 'المقارنة من الإنجاز المسجّل وحده، وليست شهادة على الإتقان ولا على صحة التلاوة. ولا تدخل فيها الاختبارات.';

/** What this student sees of one week: their own amount from this phone, their place from the server. */
function board(c: Cat, w: CompareWeek) {
  const mine = c === 'reg' ? (w.due ? Math.round((100 * w.met) / w.due) : 0) : Math.round(w[c] / 500_000);
  const L = w.L[c];
  const some = c === 'reg' ? w.due > 0 : w[c] > 0;
  return { mine, L, some, rank: L && some ? 1 + L.filter((x) => x > mine).length : null, n: (L?.length ?? 0) + 1 };
}
function own(c: Cat, events: readonly HifzEvent[], cmp: Cmp | null, w: number, today: number): string {
  if (c !== 'reg') return halves((c === 'nw' ? newFaces : reviewFaces)(events, w, w + 6));
  const r = regularity(events, w, w + 6, (cmp?.wd ?? []).map(([d, L]) => ({ d, L })), today);
  return r.due ? `${ar(r.met)} من ${nDays(r.due)}` : nDaysNom(r.act);
}
export function rankLine(cmp: Cmp, _events: readonly HifzEvent[], day: number): string {
  const w = cmp.weeks.find((x) => x.w === weekStart(day));
  const L = w ? (Object.keys(CATS) as Cat[]).map((c) => [CATS[c].t, board(c, w)] as const).filter(([, b]) => b.rank) : [];
  return L.map(([t, b]) => `${t}: ${ar(b.rank!)} من ${ar(b.n)}`).join(' · ') || 'يظهر ترتيبك بعد أول إنجاز هذا الأسبوع';
}

const FACTS: [Icon, string, string][] = [
  ['eye-off', 'بلا أسماء', 'لا يظهر اسمك ولا صورتك ولا ما تحفظه، ولا تعرف أنت غيرك.'],
  ['bar-chart-2', 'ثلاثة ترتيبات منفصلة', 'الحفظ الجديد، والمراجعة، والمداومة. لا تُجمع في رقم واحد.'],
  ['calendar', 'كل أسبوع من جديد', 'تبدأ يوم السبت. ولا تُحسب عليك أيام راحتك.'],
];
export function Compare() {
  const { snap, online } = useTogether();
  const { events, day, st, prefs } = useHifz();
  const pending = useHifzSync((s) => s.pending);
  const [c, setC] = useState<Cat>('nw');
  const [all, setAll] = useState(false);
  const [menu, setMenu] = useState(false);
  const folds = useFolds();
  const cmp = snap?.cmp ?? null;
  const wk = weekStart(day);
  const mine = useMemo(() => own(c, events, cmp, wk, day), [c, events, cmp, wk, day]);
  if (!snap) return <Page bar head={<Head title="المقارنة الأسبوعية" onBack={leave} />}><Offline /><Empty t="تظهر هذه الصفحة بعد أول اتصال." /></Page>;
  if (!cmp)
    return (
      <Page bar head={<Head title="المقارنة الأسبوعية" onBack={leave} />} foot={<><Btn big t="شارك" onPress={() => void doSocial('join', {}, { ok: 'بدأت المشاركة. توقفها متى شئت' })} /><Link t="ليس الآن" onPress={leave} /></>}>
        <Offline />
        <P size={16}>قارن إنجازك بطلاب نشاطهم قريب من نشاطك.</P>
        <Card>{FACTS.map(([i, t, d]) => <View key={t} style={s.fact}><Dot icon={i} /><View style={{ flex: 1 }}><Txt size={15.5} weight="semibold">{t}</Txt><Mut>{d}</Mut></View></View>)}</Card>
        <Mut>{HUMAN}</Mut>
      </Page>
    );
  const w = cmp.weeks.find((x) => x.w === wk);
  const b = w ? board(c, w) : null;
  const rows = b?.L && b.some ? [...b.L.map((v) => ({ v, me: false })), { v: b.mine, me: true }].sort((x, y) => y.v - x.v || (x.me ? -1 : 1)) : [];
  const i = rows.findIndex((x) => x.me);
  const top = Math.max(1, ...rows.map((x) => x.v));
  const noPlan = c === 'reg' && !planWeekdays(st).length;
  const val = (v: number) => (c === 'reg' ? `${ar(v)}٪` : v ? ar(String(v / 2).replace('.', '٫')) : '—');
  // Less than half a page rounds to nothing, and is not nothing.
  const mineVal = b && c !== 'reg' && !b.mine ? 'أقل' : val(b?.mine ?? 0);
  return (
    <Page bar head={<Head title="المقارنة الأسبوعية" sub="من السبت إلى الجمعة" onBack={leave} end={<IconBtn icon="more-vertical" label="خيارات المقارنة" onPress={() => setMenu(true)} />} />}>
      <Seg L={(Object.keys(CATS) as Cat[]).map((k) => [k, CATS[k].t] as const)} v={c} onPick={(k) => { setC(k); setAll(false); }} />
      <Offline />
      <View style={s.mine}>
        <Mut color="#d6e2dd">{`${CATS[c].did} هذا الأسبوع`}</Mut>
        <Txt weight="display" size={25} color={C.onTealPrimary} style={{ lineHeight: 42 }}>{mine}</Txt>
        {b?.rank ? <Txt size={15} color="#ecd29c">{`ترتيبك ${ar(b.rank)} من ${ar(b.n)}`}</Txt> : null}
      </View>
      {noPlan ? (
        <Card>
          <P>{prefs.cwd.length ? 'أيامك التي اخترتها:' : 'لا خطة لك، فلا أيام نقيس عليها. اختر أيامًا تلتزم بها إن أردت، ولا يلزمك إنشاء خطة.'}</P>
          <DayPick L={prefs.cwd} onPick={(d) => setPrefs({ cwd: toggleDay(prefs.cwd, d) })} />
        </Card>
      ) : null}
      {rows.length ? (
        <Card>
          <H3>مجموعتك</H3>
          {rows.map((x, j) => (all || Math.abs(j - i) <= 2 ? (
            <View key={j} style={[s.row, x.me && { backgroundColor: C.picked }]} accessible accessibilityLabel={`${x.me ? 'أنت' : 'مشارك'}، الترتيب ${ar(1 + rows.filter((y) => y.v > x.v).length)}، ${x.me ? mineVal : val(x.v)}`}>
              <Txt size={14} weight="semibold" align="center" style={{ width: 26 }}>{ar(1 + rows.filter((y) => y.v > x.v).length)}</Txt>
              <Txt size={14} weight={x.me ? 'semibold' : 'regular'} style={{ width: 50 }}>{x.me ? 'أنت' : 'مشارك'}</Txt>
              <View style={{ flex: 1 }}><Bar f={x.v / top} /></View>
              <Txt size={14} weight="semibold" style={{ minWidth: 40 }}>{x.me ? mineVal : val(x.v)}</Txt>
            </View>
          ) : null))}
          {rows.length > 5 ? <Link t={all ? 'القريبون منك فقط' : 'المجموعة كلها'} onPress={() => setAll(!all)} /> : null}
          <Mut>{c === 'reg' ? 'نسبة الالتزام.' : 'بالأوجه، مقرّبة إلى نصف وجه.'}</Mut>
        </Card>
      ) : (
        <Empty t={b?.some && !b.L ? 'مجموعتك صغيرة هذا الأسبوع، فلا نعرض الترتيب حتى لا يُعرف أصحابها.' : c === 'reg' ? 'يظهر ترتيبك حين تكون لك أيام محددة.' : 'يظهر ترتيبك بعد أول إنجاز تسجّله هذا الأسبوع.'} />
      )}
      {pending && !online ? <Mut>لديك إنجاز لم يُزامن بعد. يدخل الترتيب عند عودة الاتصال.</Mut> : null}
      <Fold t="الأسابيع السابقة" d={`${own(c, events, cmp, wk - 7, day)} في الأسبوع الماضي`} {...folds.is('hist')}>{() => (
        <>{[1, 2, 3].map((n) => {
          const from = wk - 7 * n;
          const x = cmp.weeks.find((y) => y.w === from);
          const z = x ? board(c, x) : null;
          return <Line key={n} t={`${dayDate(from)} – ${dayDate(from + 6)}`} sub={z?.rank ? `الترتيب ${ar(z.rank)} من ${ar(z.n)}` : x ? undefined : 'قبل مشاركتك، فلا ترتيب'} v={own(c, events, cmp, from, day)} />;
        })}</>
      )}</Fold>
      <Fold t="كيف يُحسب؟" {...folds.is('how')}>{() => <P>{CATS[c].how}</P>}</Fold>
      <Mut>{HUMAN}</Mut>
      <Sheet open={menu} onClose={() => setMenu(false)} title="خيارات المقارنة">
        <P>تتجدد المجموعات كل أسبوع من طلاب نشاطهم قريب من نشاطك.</P>
        <Btn soft t="أوقف مشاركتي" onPress={() => { setMenu(false); void doSocial('leave', {}, { ok: 'توقفت مشاركتك، وأُزيلت بياناتك من المجموعات' }).then((ok) => ok && leave()); }} />
        <Mut>تُزال بياناتك من المجموعات فورًا، ويبقى سجلك عندك.</Mut>
      </Sheet>
    </Page>
  );
}

// ── Challenges ──
type Mine = Challenge & { id: string };
const draftOf = (c: Challenge): Draft => ({ t: c.t, days: c.to - c.from + 1, wd: !!c.wd });
const editing = (d: Draft) => to('challenge-edit', { d: JSON.stringify(d) });
/** The plan's days as they are now; a challenge keeps its own. */
const start = (d: Draft, day: number, plan: number[]): Promise<void> =>
  act(setDoc('challenge', newId(), { t: d.t, from: day, to: day + d.days - 1, wd: d.wd && plan.length ? plan : null } satisfies Challenge)).then(() => say(`بدأ التحدي: ${targetText(d.t)}`));

export function Challenges() {
  const h = useHifz();
  const { events, docs, day, st } = h;
  const plan = weekdaysOf(h);
  const L = challengesOf(docs);
  const on = L.filter((c) => c.to >= day);
  const old = L.filter((c) => c.to < day);
  const offer = offers(events, st, day, plan, on.map((c) => c.t));
  const card = (c: Mine) => {
    const n = challengeNow(events, c, day);
    const m = targetMax(c.t);
    const ok = n >= m - 1e-4;
    const over = c.to < day;
    const name = targetText(c.t);
    return (
      <Card key={c.id}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt size={15.5} weight="semibold" style={{ flex: 1, lineHeight: 26 }}>{name}</Txt>
          {over ? <Btn soft t="أعده" label={`أعد: ${name}`} onPress={() => editing(draftOf(c))} style={{ flexGrow: 0 }} />
            : ok ? null : <IconBtn icon="x" size={18} label={`الانسحاب من ${name}`} onPress={() => void actWithUndo(setDoc('challenge', c.id, null), 'انسحبت من التحدي، وبقي إنجازك').catch(() => {})} />}
        </View>
        <Bar f={Math.min(1, n / m)} />
        <Mut>{`${ok ? 'أتممته، تقبّل الله منك' : progressText(c.t, n)} · ${over ? 'انتهى' : 'ينتهي'} ${when(c.to, day)}`}</Mut>
      </Card>
    );
  };
  return (
    <Page bar head={<Head title="التحديات" onBack={leave} />}>
      {on.map(card)}
      <Btn icon="plus" t="أنشئ تحديك" onPress={() => to('challenge-edit')} />
      {offer.length ? <H3>مقترحة من نشاطك</H3> : null}
      {offer.length ? (
        <Card>{offer.map((o) => {
          const name = targetText(o.t);
          return (
            <View key={name} style={s.fact}>
              <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`عدّل: ${name}`} onPress={() => editing(o)}><Txt size={15.5} weight="medium">{name}</Txt><Mut>{`${spanText(o.days)} · ${o.d}`}</Mut></Pressable>
              <Btn soft t="ابدأه" label={`ابدأ: ${name}`} onPress={() => void start(tidy(o, day, plan), day, plan).catch(() => {})} style={{ flexGrow: 0 }} />
            </View>
          );
        })}</Card>
      ) : null}
      {old.length ? <H3>سابقة</H3> : null}
      {old.slice(0, 12).map(card)}
      <Mut>التحدي يعدّ ما تسجّله، ولا يزيد على وردك. تنسحب منه متى شئت، ولا يراه أحد.</Mut>
    </Page>
  );
}

const KINDS: readonly TargetKind[] = ['new', 'review', 'days', 'memo', 'revs', 'exams'];
export function ChallengeEdit() {
  const { d } = useLocalSearchParams<{ d?: string }>();
  const h = useHifz();
  const { events, st, day } = h;
  const plan = weekdaysOf(h);
  const L = useMemo(() => offers(events, st, day, plan), [events, st, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState<Draft>(() => tidy(d ? (JSON.parse(d) as Draft) : (L[0] ?? { t: { m: 'days', n: 5 }, days: 7, wd: false }), day, plan));
  useBack(leave);
  return (
    <Page head={<Head title="تحدٍّ جديد" onBack={leave} />} foot={<Btn big t="ابدأ التحدي" onPress={() => void start(v, day, plan).then(leave, () => {})} />}>
      <TargetEdit v={v} onChange={setV} kinds={KINDS} today={day} plan={plan} offers={L} />
      <Mut>يُحسب ما تسجّله من اليوم. فواته لا ينقص من محفوظك شيئًا.</Mut>
    </Page>
  );
}

const s = StyleSheet.create({
  fact: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 54 },
  mine: { backgroundColor: C.primaryTeal, borderRadius: 20, padding: 15, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, borderRadius: 10, paddingHorizontal: 6 },
});
