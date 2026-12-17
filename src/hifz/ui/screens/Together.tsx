/**
 * «معًا»: the Quran companion, what the two agreed on, and the way to the
 * comparison and the challenges. All of it optional; none of it changes the
 * student's portion or map.
 */
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { searchCompanions } from '@/api/hifz';
import { BLOCKED_WORD_MESSAGE, BlockedWordError } from '@/api/reports';
import { Txt } from '@/components/ui';
import { useMyBuddies } from '@/hooks/useBuddy';
import { useIsGuestNow } from '@/hooks/useCurrentUserId';
import { useOnline } from '@/hooks/useOnline';
import { useReportContent } from '@/hooks/useReports';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { newId } from '../../engine/events';
import { challengeEnd, weekStart } from '../../engine/metrics';
import { juzStart } from '../../engine/quran';
import { doSocial, refreshSocial, useSocial, wardOf } from '../../social';
import type { FeedItem, Invite, Mate, NotifyKind, SharedGoal, Social, SocialPrefs, WardSt } from '../../social/types';
import { by, CHEERS, feedText, firstName, goalDone, goalEnd, goalName, hisWard, myWard, RX, WARD_ICON } from '../../social/words';
import { ar, clock, cnt, dayDate, dayName, dayOf, nSessions, passage, when } from '../../model/words';
import { say, useHifz } from '../../store';
import { askPick, leave, swapTo, to } from '../go';
import { Bar, Btn, C, Card, Chips, Dot, Empty, Field, Fold, H3, Head, Hint, Ic, IconBtn, Li, Link, Mut, P, Page, Row, Search, Seg, Sheet, Step, Tog, Two, useBack, useFolds } from '../kit';
import { CHALLENGES, challengesOf, rankLine } from './Compare';

/** The last word from the server, asked again whenever the screen comes to the front. */
export function useTogether(): { snap: Social | null; online: boolean } {
  const snap = useSocial((s) => s.snap);
  useFocusEffect(useCallback(() => void refreshSocial(), []));
  return { snap, online: useOnline() };
}
const clockOf = (d: Date) => clock(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
/** «أمس ٩:١٥ م» of a moment in seconds. */
const at = (sec: number): string => {
  const d = new Date(sec * 1000);
  return `${when(dayOf(d), dayOf(new Date()))} ${clockOf(d)}`;
};
export function Offline() {
  const last = useSocial((s) => s.at);
  if (useOnline()) return null;
  return <Hint icon="wifi-off" t={last ? `دون اتصال. آخر تحديث: ${at(last / 1000)}` : 'دون اتصال. تظهر هذه الصفحة بعد أول اتصال.'} />;
}
export const Face = ({ name }: { name: string }) => (
  <View style={s.face} accessible={false} importantForAccessibility="no-hide-descendants"><Txt size={17} weight="semibold" color={C.primaryTeal}>{name.trim()[0] ?? ''}</Txt></View>
);

// ── The tab ──
export function Together() {
  const { snap } = useTogether();
  const guest = useIsGuestNow();
  const state = useSocial((s) => s.state);
  const { events, docs, day } = useHifz();
  const on = challengesOf(docs).filter((c) => challengeEnd(c) >= day);
  if (guest)
    return (
      <>
        <Card>
          <H3>معًا على القرآن</H3>
          <P>رفيق قرآن تتابعان الورد معًا، ومقارنة أسبوعية بلا أسماء. يلزم لهما حساب، وما سجّلته على هاتفك يبقى كما هو.</P>
          <Btn icon="user-plus" t="أنشئ حسابًا" onPress={() => router.push('/(auth)/register')} />
        </Card>
        <ToChallenges on={on.map((c) => CHALLENGES[c.k].t)} />
      </>
    );
  const mate = snap?.mate;
  const girl = !!snap?.girl;
  return (
    <>
      <Offline />
      {!snap && state === 'failed' ? <Card><P align="center">تعذّر الاتصال بالخادم.</P><Btn soft t="أعد المحاولة" onPress={() => void refreshSocial(true)} /></Card> : null}
      {mate ? (
        <Card>
          <Li bare icon="users" t={mate.name} d={by(girl, 'رفيقك في القرآن', 'رفيقتك في القرآن')} onPress={() => to('companion')} />
          <Wards mate={mate} girl={girl} />
        </Card>
      ) : snap ? (
        <Card>
          <H3>{by(girl, 'رفيق القرآن', 'رفيقة القرآن')}</H3>
          <P>تتابعان الورد معًا، وتتفقان على أهداف، ويشجّع أحدكما الآخر.</P>
          {snap.in.length ? <Btn icon="mail" t={`دعوة من ${snap.in[0].name}`} onPress={() => to('invite')} /> : <Btn icon="user-plus" t={by(girl, 'ادعُ رفيقًا', 'ادعي رفيقة')} onPress={() => to('invite')} />}
          {snap.out.length && !snap.in.length ? <Mut>دعوتك تنتظر الرد.</Mut> : null}
        </Card>
      ) : null}
      {snap ? <Li icon="bar-chart-2" t="المقارنة الأسبوعية" d={snap.cmp ? rankLine(snap.cmp, events, day) : 'اختيارية، بلا أسماء'} onPress={() => to('compare')} /> : null}
      <ToChallenges on={on.map((c) => CHALLENGES[c.k].t)} />
      <Mut align="center">كل ما في هذه الصفحة اختياري، ولا يغيّر وردك ولا محفوظك.</Mut>
    </>
  );
}
const ToChallenges = ({ on }: { on: string[] }) => <Li icon="flag" t="التحديات" d={on.length ? on.join('، و') : 'أسبوعية وشهرية، تختارها بنفسك'} onPress={() => to('challenges')} />;

/** Today, side by side: done or not, and nothing more. */
function Wards({ mate, girl }: { mate: Mate; girl: boolean }) {
  const h = useHifz();
  const online = useOnline();
  const mine = wardOf(h);
  const one = (n: string, t: string, w: WardSt | null) => (
    <View style={[s.ward, w === 2 && { backgroundColor: C.okBg }]} accessible accessibilityLabel={`${n}: ${t}`}>
      <Ic name={w === null ? 'eye-off' : WARD_ICON[w]} size={18} color={w === 2 ? C.okInk : C.textSlate} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt size={14.5} weight="semibold" numberOfLines={1}>{n}</Txt>
        <Mut numberOfLines={1}>{t}</Mut>
      </View>
    </View>
  );
  return (
    <Two>
      {one('أنت', myWard(mine), mine)}
      {one(firstName(mate.name), online ? hisWard(mate.ward, girl) : 'غير معروف الآن', online ? mate.ward : null)}
    </Two>
  );
}

// ── The companion ──
export function Companion() {
  const { snap, online } = useTogether();
  const [cheer, setCheer] = useState(false);
  const pair = useHifzFlagsStore((f) => f.pair);
  const mate = snap?.mate;
  if (!snap || !mate)
    return (
      <Page bar head={<Head title="رفيق القرآن" onBack={leave} />}>
        <Offline />
        <Empty t="لا رفيق لك الآن." />
        {snap ? <Btn t="ادعُ رفيقًا" icon="user-plus" onPress={() => swapTo('invite')} /> : null}
      </Page>
    );
  const { girl } = snap;
  return (
    <Page bar head={<Head title={mate.name} sub={by(girl, 'رفيقك في القرآن', 'رفيقتك في القرآن')} onBack={leave} end={<IconBtn icon="settings" label="إعدادات الرفقة" onPress={() => to('companion-settings')} />} />}>
      <Offline />
      <Wards mate={mate} girl={girl} />
      {online ? <Nudge snap={snap} mate={mate} onCheer={() => setCheer(true)} /> : null}
      <Week mate={mate} girl={girl} />
      <H3>الأهداف المشتركة</H3>
      {snap.goals.map((g) => <GoalCard key={g.id} g={g} mate={mate} girl={girl} online={online} pair={pair} />)}
      {snap.goals.length ? null : <Mut>لا أهداف مشتركة. خطة كل منكما تبقى كما هي.</Mut>}
      <Btn soft icon="plus" t="اقترح هدفًا" onPress={() => to('shared-goal')} />
      <View>
        <Li icon="message-circle" t="أرسل كلمة تشجيع" d="قصيرة، عن الورد أو عن هدف بينكما" onPress={() => setCheer(true)} />
        <Li icon="clock" t="ما أنجزتماه معًا" d="الأيام والكلمات والأهداف" onPress={() => to('together')} />
      </View>
      <Cheer key={String(cheer)} open={cheer} onClose={() => setCheer(false)} snap={snap} mate={mate} />
    </Page>
  );
}
/** One suggestion at most, and only from something that happened. */
function Nudge({ snap, mate, onCheer }: { snap: Social; mate: Mate; onCheer: () => void }) {
  const { girl } = snap;
  const day = useHifz((h) => h.day);
  const [rx, setRx] = useState<FeedItem | null>(null);
  const him = firstName(mate.name);
  const done = mate.ward === 2 ? snap.feed.find((x) => x.k === 'done' && x.by === 'him' && x.rx === undefined && dayOf(new Date(x.at * 1000)) >= day) : undefined;
  const near = snap.goals.find((g) => g.st === 'on' && g.me === 100 && (g.him ?? 0) >= 50 && (g.him ?? 0) < 100 && goalEnd(g) >= day);
  const row = (t: string, b: string, go: () => void) => (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.hint, borderColor: C.hint }}>
      <View style={{ flex: 1 }}><P>{t}</P></View>
      <Btn t={b} onPress={go} style={{ flexGrow: 0 }} />
    </Card>
  );
  return (
    <>
      {done ? row(`${by(girl, 'أتم', 'أتمت')} ${him} ${by(girl, 'ورده اليوم', 'وردها اليوم')}`, by(girl, 'هنّئه', 'هنّئيها'), () => setRx(done))
        : near && mate.msg < 3 ? row(`بقي ${him} على إتمام هدفكما`, by(girl, 'شجّعه', 'شجّعيها'), onCheer)
        : mate.ward === 0 && !mate.rem ? row(by(girl, `لم يبدأ ${him} ورده اليوم`, `لم تبدأ ${him} وردها اليوم`), by(girl, 'ذكّره بلطف', 'ذكّريها بلطف'), () => void doSocial('rem', { c: mate.c }, { ok: 'أُرسل تذكير لطيف', days: 0 }))
        : null}
      <React_ x={rx} mate={mate} onClose={() => setRx(null)} />
    </>
  );
}
function React_({ x, mate, onClose }: { x: FeedItem | null; mate: Mate; onClose: () => void }) {
  return (
    <Sheet open={!!x} onClose={onClose} title="تفاعل">
      {RX.map((t, n) => <Btn key={t} soft t={t} onPress={() => { onClose(); void doSocial('rx', { c: mate.c, ref: x!.id, n }, { ok: `أُرسل: ${t}`, days: 1 }); }} />)}
    </Sheet>
  );
}
function Week({ mate, girl }: { mate: Mate; girl: boolean }) {
  const { events, day } = useHifz();
  const w = weekStart(day);
  const mine = new Set(events.filter((e) => !e.deleted && e.day >= w && e.day <= day && !e.exam && e.kind !== 'prior' && e.kind !== 'remove').map((e) => e.day - w));
  const D = [0, 1, 2, 3, 4, 5, 6];
  const his = mate.days === null ? null : new Set(D.filter((i) => mate.days! & (1 << i)));
  const both = his ? D.filter((i) => mine.has(i) && his.has(i)).length : 0;
  const row = (n: string, L: Set<number>) => (
    <View style={s.week} accessible accessibilityLabel={`${n}: ${L.size ? [...L].sort().map((i) => dayName(w + i)).join('، ') : 'لا أيام بعد'}`}>
      <Txt size={13.5} weight="medium" numberOfLines={1} style={{ width: 62 }}>{n}</Txt>
      {D.map((i) => <View key={i} style={[s.cell, L.has(i) && { backgroundColor: C.okBg }]}>{L.has(i) ? <Ic name="check" size={15} color={C.okInk} /> : null}</View>)}
    </View>
  );
  return (
    <Card>
      <H3>هذا الأسبوع</H3>
      <View style={s.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={{ width: 62 }} />
        {D.map((i) => <View key={i} style={{ flex: 1 }}><Txt size={10.5} align="center" numberOfLines={1} adjustsFontSizeToFit weight={w + i === day ? 'semibold' : 'regular'} color={w + i === day ? C.primaryTeal : C.textMuted}>{dayName(w + i).replace(/^ال/, '')}</Txt></View>)}
      </View>
      {row('أنت', mine)}
      {his ? row(firstName(mate.name), his) : null}
      <Mut>{!his ? `${by(girl, 'أيام إنجازه غير ظاهرة لك.', 'أيام إنجازها غير ظاهرة لكِ.')}` : both ? `اجتمعتما على القرآن في ${cnt(both, 'يوم واحد', 'يومين', 'أيام', 'يومًا')}.` : 'لم يجتمع إنجازكما في يوم واحد بعد.'}</Mut>
    </Card>
  );
}
function GoalCard({ g, mate, girl, online, pair }: { g: SharedGoal; mate: Mate; girl: boolean; online: boolean; pair: boolean }) {
  const day = useHifz((h) => h.day);
  const [ask, setAsk] = useState(false);
  const him = firstName(mate.name);
  const ended = g.st === 'on' && goalEnd(g) < day;
  const state = g.st === 'ask' ? (g.mine ? by(girl, 'بانتظار موافقته', 'بانتظار موافقتها') : by(girl, 'اقترحه رفيقك', 'اقترحته رفيقتك'))
    : goalDone(g) ? 'اكتمل لكما، تقبّل الله منكما'
    : ended ? 'انتهت مدته'
    : g.me === 100 ? `أتممته، وبقي ${him}`
    : `ينتهي ${when(goalEnd(g), day)}`;
  const line = (n: string, v: number | undefined) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessible accessibilityLabel={`${n} ${ar(v ?? 0)} بالمئة`}>
      <Txt size={13.5} numberOfLines={1} style={{ width: 62 }}>{n}</Txt>
      <View style={{ flex: 1 }}><Bar f={(v ?? 0) / 100} /></View>
      <Txt size={13.5} weight="semibold" style={{ minWidth: 42 }}>{v === undefined ? '—' : `${ar(v)}٪`}</Txt>
    </View>
  );
  const off = () => void doSocial('goal_off', { c: mate.c, ref: g.id }, { ok: g.st === 'ask' && !g.mine ? 'اعتذرت عن الهدف' : 'أُلغي الهدف المشترك، وبقي إنجازك' });
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Txt size={15.5} weight="semibold" style={{ lineHeight: 26 }}>{goalName(g)}</Txt>
          <Mut>{`${g.m === 'each' ? 'ينجزه كل منكما وحده' : 'تتعاونان عليه'} · ${state}`}</Mut>
        </View>
        {(g.st === 'on' && !ended) || g.mine ? <IconBtn icon="x" size={18} label={`إلغاء الهدف ${goalName(g)}`} onPress={() => setAsk(true)} /> : null}
      </View>
      {g.st === 'on' && g.m === 'each' ? <>{line('أنت', g.me)}{line(him, online ? g.him : undefined)}</> : null}
      {g.st === 'on' && g.m === 'co' && !pair ? <Mut>يُحسب حين يُفتح التسميع المباشر.</Mut> : null}
      {g.st === 'ask' && !g.mine ? (
        <Two>
          <Btn t="أوافق" onPress={() => void doSocial('goal_yes', { c: mate.c, ref: g.id }, { ok: 'بدأ الهدف' })} />
          <Btn soft t="أعتذر" onPress={off} />
        </Two>
      ) : null}
      <Sheet open={ask} onClose={() => setAsk(false)} title="إلغاء الهدف المشترك؟" foot={<><Btn t="ألغِ الهدف" onPress={() => { setAsk(false); off(); }} /><Link t="إبقاؤه" onPress={() => setAsk(false)} /></>}>
        <P>يتوقف عند الطرفين. ويبقى لكل منكما ما أنجزه في سجله.</P>
      </Sheet>
    </Card>
  );
}
function Cheer({ open, onClose, snap, mate }: { open: boolean; onClose: () => void; snap: Social; mate: Mate }) {
  const [t, setT] = useState('');
  const [about, setAbout] = useState('');
  const day = useHifz((h) => h.day);
  const goals = snap.goals.filter((g) => g.st === 'on' && goalEnd(g) >= day);
  const send = () => {
    if (!t.trim()) return say('اختر كلمة أو اكتبها');
    onClose();
    void doSocial('msg', { c: mate.c, text: t.trim(), ...(about ? { ref: about } : {}) }, { ok: 'أُرسلت', days: 1 });
  };
  const left = Math.max(0, 3 - mate.msg);
  return (
    <Sheet open={open} onClose={onClose} title="كلمة تشجيع" foot={<Btn big off={!left} t="أرسل" onPress={send} />}>
      {goals.length ? <><Mut>عن ماذا؟</Mut><Chips L={[['', 'ورد اليوم'] as const, ...goals.map((g) => [g.id, goalName(g)] as const)]} on={(k) => k === about} onPick={setAbout} /></> : null}
      <Chips wide L={CHEERS.map((x) => [x, x] as const)} on={(k) => k === t} onPick={setT} />
      <Field label="أو اكتب كلمة قصيرة" v={t} onChange={setT} max={120} />
      <Mut>{left ? `بقي لك اليوم ${cnt(left, 'رسالة واحدة', 'رسالتان', 'رسائل', 'رسالة')}.` : 'أرسلت ثلاث رسائل اليوم، وهذا هو الحد.'}</Mut>
    </Sheet>
  );
}

// ── Inviting ──
export function Invite() {
  const { snap, online } = useTogether();
  const guest = useIsGuestNow();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ q: string; L: { id: string; name: string }[] | null } | null>(null);
  const [see, setSee] = useState<Invite | null>(null);
  const buddies = useMyBuddies({ enabled: !guest });
  const folds = useFolds();
  useEffect(() => {
    const x = q.trim();
    if (x.length < 2 || !online) return setFound(null);
    let on = true;
    const t = setTimeout(() => void searchCompanions(x).then((L) => on && setFound({ q: x, L }), () => on && setFound({ q: x, L: null })), 350);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [q, online]);
  const girl = !!snap?.girl;
  useEffect(() => {
    if (snap?.mate) swapTo('companion');
  }, [snap?.mate]);
  if (!snap) return <Page bar head={<Head title="ادعُ رفيقًا" onBack={leave} />}><Offline /><Empty t="تظهر هذه الصفحة بعد أول اتصال." /></Page>;
  const isOut = (id: string) => snap.out.some((x) => x.id === id);
  const person = (x: { id: string; name: string }, d?: string) => (
    <View key={x.id} style={s.person}>
      <Face name={x.name} />
      <View style={{ flex: 1, minWidth: 0 }}><Txt size={15} weight="medium">{x.name}</Txt>{d ? <Mut>{d}</Mut> : null}</View>
      {isOut(x.id) ? <Mut>أُرسلت</Mut> : <Btn soft t={by(girl, 'ادعه', 'ادعيها')} label={`${by(girl, 'ادعُ', 'ادعي')} ${x.name}`} onPress={() => void doSocial('invite', { to: x.id }, { ok: `أُرسلت الدعوة إلى ${x.name}` })} style={{ flexGrow: 0 }} />}
    </View>
  );
  const mine = (buddies.data ?? []).filter((b) => !snap.blocks.some((z) => z.id === b.buddyId));
  return (
    <Page bar head={<Head title={by(girl, 'ادعُ رفيقًا', 'ادعي رفيقة')} onBack={leave} />}>
      <Offline />
      {snap.in.map((x) => (
        <Card key={x.c}>
          <View style={[s.person, { borderBottomWidth: 0 }]}><Face name={x.name} /><View style={{ flex: 1 }}><Txt size={15.5} weight="semibold">{x.name}</Txt><Mut>{by(girl, 'يدعوك لتكونا رفيقي قرآن', 'تدعوكِ لتكونا رفيقتي قرآن')}</Mut></View></View>
          <Two>
            <Btn t="أقبل" onPress={() => setSee(x)} />
            <Btn soft t="أعتذر" onPress={() => void doSocial('decline', { ref: x.c }, { ok: 'اعتذرت عن الدعوة' })} />
          </Two>
          <Link bad t={by(girl, 'احظره', 'احظريها')} onPress={() => void doSocial('block', { to: x.id }, { ok: `حُظر ${x.name}، ولن يصلك منه شيء` })} />
        </Card>
      ))}
      {snap.out.length ? <H3>دعوات تنتظر الرد</H3> : null}
      {snap.out.map((x) => (
        <View key={x.c} style={s.person}>
          <Face name={x.name} />
          <View style={{ flex: 1 }}><Txt size={15} weight="medium">{x.name}</Txt><Mut>{`أُرسلت ${when(dayOf(new Date(x.at * 1000)), snap.day)}، وتنتهي بعد ٧ أيام`}</Mut></View>
          <Btn soft t="إلغاء" label={`إلغاء دعوة ${x.name}`} onPress={() => void doSocial('cancel', { ref: x.c }, { ok: 'أُلغيت الدعوة' })} style={{ flexGrow: 0 }} />
        </View>
      ))}
      {mine.length ? <><H3>{by(girl, 'رفيق الدراسة', 'رفيقة الدراسة')}</H3><Mut>العلاقتان مستقلتان: تدعوه هنا إن أردت.</Mut>{mine.map((b) => person({ id: b.buddyId, name: b.displayName }, 'في الدروس'))}</> : null}
      <H3>{mine.length ? 'أو ابحث بالاسم' : 'ابحث بالاسم'}</H3>
      <Search v={q} onChange={setQ} placeholder="الاسم في التطبيق" label="بحث بالاسم" />
      {q.trim().length < 2 ? <Mut>اكتب حرفين من الاسم على الأقل.</Mut> : found === null ? null : found.L === null ? <Mut>تعذّر البحث. حاول مرة أخرى.</Mut> : found.L.length ? found.L.map((x) => person(x)) : <Mut>لا أحد بهذا الاسم ممن يمكن دعوتهم.</Mut>}
      {found?.L?.length === 20 ? <Mut>تظهر أول ٢٠ نتيجة. اكتب مزيدًا من الاسم.</Mut> : null}
      <Mut>{by(girl, 'يظهر له اسمك فقط. لا يرى محفوظك ولا ملاحظاتك ولا تسجيلاتك.', 'يظهر لها اسمكِ فقط. لا ترى محفوظكِ ولا ملاحظاتكِ ولا تسجيلاتكِ.')}</Mut>
      {snap.blocks.length ? (
        <Fold t="المحظورون" d={snap.blocks.map((z) => z.name).join('، ')} {...folds.is('blk')}>{() => (
          <>{snap.blocks.map((z) => <Row key={z.id} t={z.name}><Btn soft t="ارفع الحظر" label={`ارفع الحظر عن ${z.name}`} onPress={() => void doSocial('unblock', { to: z.id }, { ok: `رُفع الحظر عن ${z.name}` })} style={{ flexGrow: 0 }} /></Row>)}</>
        )}</Fold>
      ) : null}
      <Sheet
        open={!!see}
        onClose={() => setSee(null)}
        title={by(girl, `ماذا يرى ${see ? firstName(see.name) : ''}؟`, `ماذا ترى ${see ? firstName(see.name) : ''}؟`)}
        foot={<Btn big t="ابدآ الرفقة" onPress={() => { const x = see!; setSee(null); void doSocial('accept', { ref: x.c }, { ok: 'بدأتما رفقة القرآن' }); }} />}
      >
        <Shows prefs={snap.prefs} />
        <Mut>لا محفوظك ولا ملاحظاتك ولا تسجيلاتك. وتغيّر هذا متى شئت.</Mut>
      </Sheet>
    </Page>
  );
}
const savePrefs = (p: SocialPrefs) => {
  const { snap } = useSocial.getState();
  // At once on the screen; the server's answer follows.
  if (snap) useSocial.setState({ snap: { ...snap, prefs: p } });
  void doSocial('prefs', p as unknown as Record<string, unknown>, { days: 30 });
};
const Shows = ({ prefs: p }: { prefs: SocialPrefs }) => (
  <>
    <Tog on={p.ward} t="أنجزتُ وردي أم لا" d="دون مقداره ولا موضعه" onToggle={() => savePrefs({ ...p, ward: !p.ward })} />
    <Tog on={p.reg} t="أيام إنجازي هذا الأسبوع" onToggle={() => savePrefs({ ...p, reg: !p.reg })} />
  </>
);

// ── The companionship's settings ──
const NOTIFY: [NotifyKind, string][] = [['enc', 'التشجيع والرسائل'], ['rem', 'التذكير بالورد'], ['goal', 'الأهداف المشتركة']];
export function CompanionSettings() {
  const { snap } = useTogether();
  const pair = useHifzFlagsStore((f) => f.pair);
  const [ask, setAsk] = useState<'end' | 'block' | null>(null);
  const mate = snap?.mate;
  if (!snap || !mate) return <Page bar head={<Head title="إعدادات الرفقة" onBack={leave} />}><Empty t="لا رفيق لك الآن." /></Page>;
  const { prefs: p, girl } = snap;
  const him = firstName(mate.name);
  const go = async () => {
    const block = ask === 'block';
    setAsk(null);
    if (await doSocial(block ? 'block' : 'end', block ? { to: mate.id } : { c: mate.c }, { ok: block ? `حُظر ${mate.name}، ولن يصلك منه شيء` : 'انتهت الرفقة، وبقي سجلك عندك' })) router.dismissTo({ pathname: '/(student)/hifz', params: { t: 'tog' } } as never);
  };
  return (
    <Page bar head={<Head title="إعدادات الرفقة" onBack={leave} />}>
      <Card>
        <H3>{by(girl, `ماذا يرى ${him}؟`, `ماذا ترى ${him}؟`)}</H3>
        <Shows prefs={p} />
        <Mut>{by(girl, 'لا يرى أبدًا: محفوظك، وتعثراتك، وملاحظاتك، وتسجيلاتك، ونتائج اختباراتك، وترتيبك.', 'لا ترى أبدًا: محفوظكِ، وتعثراتكِ، وملاحظاتكِ، وتسجيلاتكِ، ونتائج اختباراتكِ، وترتيبكِ.')}</Mut>
      </Card>
      <Card>
        <H3>{by(girl, 'إشعاراته', 'إشعاراتها')}</H3>
        {(pair ? [['req', 'طلبات التسميع والمواعيد'] as [NotifyKind, string], ...NOTIFY] : NOTIFY).map(([k, t]) => {
          const on = p.nt[k] !== false;
          const { [k]: _, ...rest } = p.nt;
          return <Tog key={k} on={on} t={t} onToggle={() => savePrefs({ ...p, nt: on ? { ...rest, [k]: false } : rest })} />;
        })}
        <Mut>التذكير مرة واحدة في اليوم على الأكثر، والرسائل ثلاث. ولا يرن شيء منها بين ١١ ليلًا و٥ صباحًا بتوقيت مكة.</Mut>
      </Card>
      <Btn soft t="إنهاء الرفقة" onPress={() => setAsk('end')} />
      <Link bad t={by(girl, `حظر ${him}`, `حظر ${him}`)} onPress={() => setAsk('block')} />
      <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask === 'block' ? `حظر ${mate.name}؟` : `إنهاء الرفقة مع ${mate.name}؟`} foot={<><Btn bad={ask === 'block'} t={ask === 'block' ? 'احظر' : 'إنهاء الرفقة'} label={ask === 'block' ? 'تأكيد الحظر' : 'تأكيد الإنهاء'} onPress={() => void go()} /><Link t="إبقاؤها" onPress={() => setAsk(null)} /></>}>
        <P>{`${ask === 'block' ? 'تنتهي الرفقة، ولا يستطيع أحدكما دعوة الآخر. ' : ''}تتوقف الأهداف المشتركة، ولا يرى أحدكما حال الآخر. ويبقى لك سجلك كاملًا.`}</P>
      </Sheet>
    </Page>
  );
}

// ── What passed between the two ──
const REASONS = ['كلام غير لائق', 'إزعاج', 'سبب آخر'];
export function TogetherLog() {
  const { snap } = useTogether();
  const [rx, setRx] = useState<FeedItem | null>(null);
  const [bad, setBad] = useState<FeedItem | null>(null);
  const report = useReportContent();
  const mate = snap?.mate;
  const send = (reason: string) => {
    const x = bad!;
    setBad(null);
    report.mutate({ contentType: 'companion', contentId: x.id, reason }, {
      onSuccess: () => say('وصل بلاغك إلى الإدارة'),
      onError: (e) => say(e instanceof BlockedWordError ? BLOCKED_WORD_MESSAGE : (e as Error).message.startsWith('سبق') ? (e as Error).message : 'تعذّر إرسال البلاغ. حاول مرة أخرى.'),
    });
  };
  return (
    <Page bar gap={0} head={<Head title="ما أنجزتماه معًا" onBack={leave} />}>
      <Offline />
      {!mate || !snap?.feed.length ? <Mut>لا شيء بعد.</Mut> : snap.feed.map((x) => (
        <View key={x.id} style={s.person}>
          <View style={{ flex: 1 }}>
            <P>{feedText(x, mate, snap.goals, snap.girl)}</P>
            <Mut>{`${at(x.at)}${x.rx !== undefined ? ` · ${x.by === 'me' ? 'الرد' : 'رددت'}: ${RX[x.rx]}` : ''}`}</Mut>
          </View>
          {x.by === 'him' && x.rx === undefined ? <Btn soft t="تفاعل" label={`تفاعل مع: ${feedText(x, mate, snap.goals, snap.girl)}`} onPress={() => setRx(x)} style={{ flexGrow: 0 }} /> : null}
          {x.by === 'him' && x.k === 'msg' ? <IconBtn icon="flag" size={17} color={C.textSlate} label={`إبلاغ عن: ${x.t}`} onPress={() => setBad(x)} /> : null}
        </View>
      ))}
      {mate ? <Mut style={{ paddingTop: 12 }}>تبقى هنا ٣٠ يومًا.</Mut> : null}
      {mate ? <React_ x={rx} mate={mate} onClose={() => setRx(null)} /> : null}
      <Sheet open={!!bad} onClose={() => setBad(null)} title="إبلاغ الإدارة">
        <P>{`«${bad?.t ?? ''}»`}</P>
        <Mut>تصل الكلمة وسببك إلى الإدارة وحدها.</Mut>
        {REASONS.map((r) => <Btn key={r} soft t={r} onPress={() => send(r)} />)}
      </Sheet>
    </Page>
  );
}

// ── A goal for two ──
const SPAN = [[7, 'أسبوع'], [14, 'أسبوعان'], [30, 'شهر']] as const;
export function SharedGoalNew() {
  const { snap } = useTogether();
  const day = useHifz((h) => h.day);
  const pair = useHifzFlagsStore((f) => f.pair);
  const [g, setG] = useState({ m: 'each' as 'each' | 'co', v: 'review' as 'review' | 'new', a: juzStart(29), b: 6235, k: 5, days: 7 as 7 | 14 | 30 });
  const set = (x: Partial<typeof g>) => setG((was) => ({ ...was, ...x }));
  useBack(leave);
  const mate = snap?.mate;
  if (!mate) return <Page head={<Head title="هدف مشترك" onBack={leave} />}><Empty t="لا رفيق لك الآن." /></Page>;
  const send = async () => {
    const body = g.m === 'each' ? { m: g.m, v: g.v, a: g.a, b: g.b, days: g.days } : { m: g.m, k: g.k, days: g.days };
    if (await doSocial('goal', { c: mate.c, ...body }, { ok: 'أُرسل الهدف، ويبدأ بعد الموافقة', days: 3 })) leave();
  };
  return (
    <Page head={<Head title="هدف مشترك" onBack={leave} />} foot={<><Txt size={14.5} align="center" weight="semibold">{`${goalName(g)} · حتى ${dayDate(day + g.days - 1)}`}</Txt><Btn big t={`أرسله إلى ${firstName(mate.name)}`} onPress={() => void send()} /></>}>
      {pair ? <Seg L={[['each', 'لكل منكما'], ['co', 'تعاوني']] as const} v={g.m} onPick={(m) => set({ m })} /> : null}
      {g.m === 'each' ? (
        <Card>
          <Seg L={[['review', 'مراجعة'], ['new', 'حفظ']] as const} v={g.v} onPick={(v) => set({ v })} />
          <Li bare icon="book-open" t={passage(g.a, g.b)} d="المقطع، والمسه لتغيّره" onPress={() => askPick({ k: 'goal', cur: [g.a, g.b], onPick: ([[a, b]]) => set({ a, b }) })} />
        </Card>
      ) : <Card><Row t="كم جلسة؟"><Step name="الجلسات" v={nSessions(g.k)} onStep={(x) => set({ k: Math.min(20, Math.max(2, g.k + x)) })} /></Row></Card>}
      <H3>المدة</H3>
      <Seg L={SPAN} v={g.days} onPick={(days) => set({ days })} />
      <Mut>{g.m === 'each' ? 'ينجزه كل منكما وحده، ولا يشترط أن تتشابه خطتاكما. يُحسب ما يسجله كل منكما من يوم بدء الهدف.' : 'تُحسب الجلسة حين تحفظان ملخصها.'}</Mut>
    </Page>
  );
}

const s = StyleSheet.create({
  face: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.picked, alignItems: 'center', justifyContent: 'center' },
  ward: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 58, borderRadius: 14, backgroundColor: C.surfaceInset, paddingHorizontal: 11, paddingVertical: 7 },
  week: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cell: { flex: 1, height: 30, borderRadius: 8, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: C.borderSand2 },
});
