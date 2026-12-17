/**
 * The weekly comparison: three separate orders, no names; and the challenges,
 * which are the student's own and are counted on this phone alone.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import type { Doc } from '../../db/store';
import { newId, type HifzEvent } from '../../engine/events';
import { challengeEnd, challengeMax, challengeNow, newFaces, planWeekdays, regularity, reviewFaces, weekStart, type Challenge, type ChallengeKind } from '../../engine/metrics';
import { toggleDay } from '../../model/wird';
import { ar, dayDate, nDays, nDaysNom, nFaces, nSessions, when } from '../../model/words';
import { actWithUndo, act, say, setDoc, setPrefs, useHifz } from '../../store';
import { doSocial, weekdaysOf } from '../../social';
import type { Cat, Compare as Cmp, CompareWeek } from '../../social/types';
import { half, halves } from '../../social/words';
import { useHifzSync } from '../../sync';
import { leave } from '../go';
import { Bar, Btn, C, Card, DayPick, Dot, Empty, Fold, H3, Head, IconBtn, Line, Link, Mut, P, Page, Seg, Sheet, useFolds, type Icon } from '../kit';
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
export const CHALLENGES: Record<ChallengeKind, { t: string; days: string; of: (n: number, max: number) => string }> = {
  new5: { t: 'حفظ خمسة أوجه', days: 'ثلاثون يومًا', of: (n, m) => `${pages(n)} من ${nFaces(m)}` },
  rev5: { t: 'مراجعة خمسة أجزاء', days: 'ثلاثون يومًا', of: (n, m) => `${pages(n)} من ${nFaces(m)}` },
  reg7: { t: 'الانتظام أسبوعًا', days: 'سبعة أيام', of: (n, m) => `${ar(n)} من ${nDays(m)}` },
  ses5: { t: 'خمس جلسات مراجعة', days: 'سبعة أيام', of: (n, m) => `${ar(n)} من ${nSessions(m)}` },
};
const pages = (n: number) => (n < 0.05 ? ar(0) : ar(String(half(Math.max(0.5, n))).replace('.', '٫')));
export const challengesOf = (docs: Map<string, Doc>): (Challenge & { id: string })[] =>
  [...docs.values()].filter((d) => d.kind === 'challenge' && d.body !== null).map((d) => ({ ...(d.body as Challenge), id: d.key })).sort((x, y) => challengeEnd(y) - challengeEnd(x) || (x.id < y.id ? -1 : 1));

export function Challenges() {
  const h = useHifz();
  const { events, docs, day } = h;
  const L = challengesOf(docs);
  const on = L.filter((c) => challengeEnd(c) >= day);
  const old = L.filter((c) => challengeEnd(c) < day);
  const free = (Object.keys(CHALLENGES) as ChallengeKind[]).filter((k) => !on.some((c) => c.k === k));
  const join = (k: ChallengeKind) => {
    const wd = weekdaysOf(h);
    void act(setDoc('challenge', newId(), { k, from: day, wd: k === 'reg7' && wd.length ? wd : null } satisfies Challenge)).then(() => say(`بدأ التحدي: ${CHALLENGES[k].t}`), () => {});
  };
  const card = (c: Challenge & { id: string }) => {
    const n = challengeNow(events, c, day);
    const m = challengeMax(c);
    const ok = n >= m - 1e-6;
    const over = challengeEnd(c) < day;
    return (
      <Card key={c.id}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt size={15.5} weight="semibold" style={{ flex: 1, lineHeight: 26 }}>{CHALLENGES[c.k].t}</Txt>
          {over || ok ? null : <IconBtn icon="x" size={18} label={`الانسحاب من ${CHALLENGES[c.k].t}`} onPress={() => void actWithUndo(setDoc('challenge', c.id, null), 'انسحبت من التحدي، وبقي إنجازك').catch(() => {})} />}
        </View>
        <Bar f={n / m} />
        <Mut>{`${ok ? 'أتممته، تقبّل الله منك' : CHALLENGES[c.k].of(n, m)} · ${over ? 'انتهى' : 'ينتهي'} ${when(challengeEnd(c), day)}`}</Mut>
      </Card>
    );
  };
  return (
    <Page bar head={<Head title="التحديات" onBack={leave} />}>
      {on.map(card)}
      {free.length ? <H3>{on.length ? 'أضف تحديًا' : 'اختر تحديًا'}</H3> : null}
      {free.length ? (
        <Card>{free.map((k) => (
          <View key={k} style={s.fact}>
            <View style={{ flex: 1 }}><Txt size={15.5} weight="medium">{CHALLENGES[k].t}</Txt><Mut>{`${CHALLENGES[k].days} من اليوم`}</Mut></View>
            <Btn soft t="ابدأه" label={`ابدأ: ${CHALLENGES[k].t}`} onPress={() => join(k)} style={{ flexGrow: 0 }} />
          </View>
        ))}</Card>
      ) : null}
      {old.length ? <H3>سابقة</H3> : null}
      {old.slice(0, 12).map(card)}
      <Mut>التحدي يعدّ ما تسجّله، ولا يزيد على وردك. تنسحب منه متى شئت، ولا يراه أحد.</Mut>
    </Page>
  );
}

const s = StyleSheet.create({
  fact: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 54 },
  mine: { backgroundColor: C.primaryTeal, borderRadius: 20, padding: 15, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, borderRadius: 10, paddingHorizontal: 6 },
});
