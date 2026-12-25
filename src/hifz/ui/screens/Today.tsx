/** «اليوم»: the day's portion in the order it is done, and four ways to start by oneself. */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useTasmeeAi } from '@/hooks/useTasmeeAi';

import type { HifzEvent } from '../../engine/events';
import { project, type PlanItem } from '../../engine/plan';
import { faces, norm, size, some } from '../../engine/segs';
import { eventsOn, progress, workedOn } from '../../model/day';
import { nearDays, anyKept, guessMode, hasWard, previewDay, template, wirdOn } from '../../model/wird';
import { amount, ar, cnt, dayName, everyDays, nFaces, nQuestions, nSpots, nTime, passage, passages, planMinutes, when } from '../../model/words';
import { act, changeToday, endSession, say, setPrefs, useHifz } from '../../store';
import { LeftTake } from '../../recording/ui';
import { examName } from '../exam';
import { askPick, itemMark, openSession, to } from '../go';
import { Btn, C, Card, Dot, H3, Ic, IconBtn, Li, Link, Mut, P, Ring, Sheet, Two, type Icon } from '../kit';
import { itemIcon, itemName, KIND, SMART_TEST, START } from '../names';
import { recordOutside, saveWird, setEase } from '../ward';
import { useSocial } from '../../social';
import { PairRow } from './Pair';

/** «حفظت النبأ ١–٥» */
export function doneText(e: HifzEvent): string {
  if (e.exam) return `${examName(e.exam)}، ${e.exam.q.length ? nQuestions(e.exam.q.length) : 'دون إجابة'}`;
  if (e.kind === 'quiz') return `اختبار متشابهات، ${nQuestions(e.quiz?.length ?? 0)}`;
  if (e.kind === 'random') return `اختبار ${nSpots(e.n ?? 0)}`;
  const L = workedOn(e);
  const isNew = e.kind === 'new' || (e.kind === 'external' && e.src === 'new');
  const verb = isNew ? (some(e.nw ?? []) ? 'حفظت' : e.pr ? 'تدربت على' : 'جدّدت حفظ') : e.kind === 'test' ? 'سمّعت' : 'راجعت';
  return L.length ? `${verb} ${passages(L)}` : verb;
}
const DoneRow = ({ e, ward }: { e: HifzEvent; ward: boolean }) => (
  <View style={s.row} accessible accessibilityLabel={`${doneText(e)}، تم`}>
    <Dot icon="check" bg={C.okBg} ink={C.okInk} />
    <View style={{ flex: 1 }}>
      <Txt size={15} color={C.textSlate} style={{ lineHeight: 24 }}>{doneText(e)}</Txt>
      {ward && !e.src && e.kind !== 'quiz' && e.kind !== 'random' ? <Mut>خارج الورد</Mut> : null}
    </View>
    <Txt size={14} weight="semibold" color={C.okInk} style={{ paddingEnd: 8 }}>تم</Txt>
  </View>
);

/**
 * The four actions: each opens its own screen and changes nothing here. Two by two where one row
 * would squeeze the words. All four are the same width (owner 2026-12-25); a name that is a little
 * long for its tile («تسميع ذكي», where the app listens) is drawn a little smaller, on one line.
 */
const ACTIONS: [string, Icon, () => void][] = [
  ...(['new', 'review', 'test'] as const).map((k): [string, Icon, () => void] => [START[k].t, START[k].icon, () => askPick({ k })]),
  ['اختبارات', 'edit-3', () => to('exams')],
];
function Actions() {
  const narrow = useWindowDimensions().width < 380;
  const smart = useTasmeeAi().available;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: narrow ? 9 : 7 }}>
      {ACTIONS.map(([name, icon, go]) => {
        const listens = smart && name === START.test.t;
        const t = listens ? SMART_TEST : name;
        return (
          <Pressable key={name} onPress={go} accessibilityRole="button" accessibilityLabel={t} style={({ pressed }) => [s.action, narrow && { flexBasis: '45%' }, pressed && { backgroundColor: C.surfaceInset }]}>
            <View style={s.actionIcon}><Ic name={icon} size={24} color={C.accentBrass} /></View>
            <Txt size={narrow ? 16.5 : 16} weight="semibold" align="center" color={C.primaryTeal} style={{ alignSelf: 'stretch' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{t}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** One row from «معًا», only when someone waits for an answer. */
function Asked() {
  const snap = useSocial((s) => s.snap);
  if (!snap) return null;
  const goal = snap.goals.find((g) => g.st === 'ask' && !g.mine);
  if (snap.in.length && !snap.mate) return <Li icon="user-plus" t={`دعوة من ${snap.in[0].name}`} d="لتكونا رفيقي قرآن" onPress={() => to('invite')} />;
  return goal && snap.mate ? <Li icon="target" t={`هدف مشترك من ${snap.mate.name}`} d="ينتظر موافقتك" onPress={() => to('companion')} /> : null;
}

export function Today() {
  const h = useHifz();
  const [open, setOpen] = useState<string | null>(null);
  const done = useMemo(() => eventsOn(h.events, h.day), [h.events, h.day]);
  const ward = hasWard(h.st, h.day);
  const items = h.plan.items;
  const g = progress(done, h.today, h.plan);
  const { resume } = h;
  const resumeIn = !!resume?.src && items.some((x) => x.key === resume.src);
  const last = useMemo(() => h.events.reduce((m, e) => (e.deleted ? m : Math.max(m, e.day)), 0), [h.events]);
  const away = last > 0 && h.day - last >= 5 && h.st.ease < h.day;
  const left = `نحو ${nTime(planMinutes(items))}`;
  const item = items.find((x) => x.key === open) ?? null;

  return (
    <>
      {away ? (
        <Card style={{ borderColor: C.accentBrass }}>
          <Txt weight="display" size={19} color={C.primaryTeal} style={{ lineHeight: 32 }}>مرحبًا بعودتك</Txt>
          <P>{ward ? 'لم يتراكم عليك شيء. هذا ورد يوم واحد.' : 'راجع ما شئت، متى شئت.'}</P>
          {ward ? <Btn soft t="خفّفه إلى النصف ثلاثة أيام" onPress={() => void act(setEase(h.day + 2)).then(() => say(`نصف المقدار حتى ${dayName(h.day + 2)}`), () => {})} /> : null}
        </Card>
      ) : null}

      <PairRow place="today" />
      <Asked />
      <LeftTake />
      {resume && !resumeIn ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ flex: 1 }}><Mut>جلسة لم تكتمل</Mut><Txt size={15.5} weight="semibold">{passage(resume.a, resume.b)}</Txt></View>
          <Btn t="أكمل" label={`أكمل ${passage(resume.a, resume.b)}`} onPress={() => openSession(resume)} style={{ flexGrow: 0 }} />
          <IconBtn icon="x" size={18} label="إزالة الجلسة غير المكتملة" onPress={() => { endSession(null); say('أُزيلت الجلسة غير المكتملة', 'تراجع', () => endSession(resume)); }} />
        </Card>
      ) : null}

      {ward ? (
        <View style={s.ward}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Txt weight="display" size={23} color={C.onTealPrimary} style={{ lineHeight: 38 }} accessibilityRole="header">ورد اليوم</Txt>
              <Txt size={15} color={C.onTealPrimary} style={{ lineHeight: 25 }}>
                {!items.length
                  ? done.length ? 'أتممت ورد اليوم، تقبّل الله منك.' : 'لا شيء مطلوب منك اليوم.'
                  : g.done ? `أنجزت ${Math.round(g.done) ? ar(Math.round(g.done)) : 'أقل من وجه'} من ${nFaces(g.all)}` : `${nFaces(g.all)} · ${left}`}
              </Txt>
              {items.length && g.done ? <Mut color="#d6e2dd">{`بقي ${left}`}</Mut> : null}
            </View>
            {items.length || g.done ? (
              <View accessible accessibilityLabel={`نسبة الإنجاز ${ar(Math.round(g.share * 100))} بالمئة`}>
                <Ring f={g.share} size={68} stroke={7} color={C.accentBrass} track="#47716a">
                  {items.length && g.done ? <Txt size={16} weight="semibold" color={C.onTealPrimary}>{`${ar(Math.min(99, Math.round(g.share * 100)))}٪`}</Txt> : <Ic name={items.length ? 'book-open' : 'check'} size={22} color={C.onTealPrimary} />}
                </Ring>
              </View>
            ) : null}
          </View>
          {items.length ? (
            <Btn big brass icon="play" t={resumeIn || g.done ? 'أكمل ورد اليوم' : 'ابدأ ورد اليوم'} onPress={() => openSession(resumeIn ? resume! : itemMark(items[0]))} />
          ) : (
            <NextUp />
          )}
          {h.st.ease >= h.day ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
              <Txt size={14} color={C.onTealPrimary}>{`مخفّف إلى النصف حتى ${dayName(h.st.ease)}.`}</Txt>
              <Link t="أعده كاملًا" color="#ecd29c" onPress={() => void act(setEase(0)).then(() => say('عاد وردك كاملًا'), () => {})} />
            </View>
          ) : null}
        </View>
      ) : null}
      {ward ? <H3>{items.length ? 'أو اختر بنفسك' : 'تريد المزيد؟'}</H3> : null}
      <Actions />
      {ward && (done.length || items.length) ? (
        <Card style={s.list}>
          {done.map((e) => <DoneRow key={e.id} e={e} ward />)}
          {items.map((x) => <ItemRow key={x.key} x={x} resumed={resume?.src === x.key} onMore={() => setOpen(x.key)} />)}
        </Card>
      ) : null}
      {!ward && done.length ? <Card style={s.list}><H3 style={{ paddingHorizontal: 8, paddingTop: 6 }}>أنجزت اليوم</H3>{done.map((e) => <DoneRow key={e.id} e={e} ward={false} />)}</Card> : null}
      {ward ? null : <OfferWard />}
      {anyKept(h.st) ? null : <Li icon="help-circle" t="دليل الاستخدام" d="كيف تبدأ وتستفيد من المنظومة" onPress={() => to('guide')} />}
      {anyKept(h.st) ? null : <Li icon="plus" t="أضف ما تحفظه من قبل" d="أجزاء أو سور، لتراجعها هنا" onPress={() => to('own')} />}
      <ItemSheet x={item} onClose={() => setOpen(null)} />
    </>
  );
}

function ItemRow({ x, resumed, onMore }: { x: PlanItem; resumed: boolean; onMore: () => void }) {
  const { docs, st } = useHifz();
  const name = itemName(x, docs, st.rv);
  const go = resumed ? 'أكمل' : 'ابدأ';
  return (
    <View style={s.row}>
      <Pressable onPress={() => openSession(itemMark(x))} accessibilityRole="button" accessibilityLabel={`${go}: ${name}، ${passages(x.segs)}`} style={({ pressed }) => [s.item, pressed && { opacity: 0.75 }]}>
        <Dot icon={itemIcon(x, docs)} bg={KIND[x.k].bg} ink={KIND[x.k].ink} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Mut>{`${name} · ${amount(x.w, x.n)}`}</Mut>
          <Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{passages(x.segs)}</Txt>
        </View>
        <View style={s.go}><Txt size={14} weight="semibold" color={C.onTealPrimary} align="center">{go}</Txt></View>
      </Pressable>
      <IconBtn icon="more-vertical" size={19} color={C.textSlate} label={`خيارات: ${name}`} onPress={onMore} style={{ width: 40, height: 54 }} />
    </View>
  );
}
function NextUp() {
  const { st, day } = useHifz();
  const next = useMemo(() => project(st, day, 8).find((x) => x.d > day && x.items.length), [st, day]);
  return next ? <Txt size={14} color="#d6e2dd">{`التالي ${when(next.d, day)}: ${passages(next.items[0].segs)}`}</Txt> : null;
}

function ItemSheet({ x, onClose }: { x: PlanItem | null; onClose: () => void }) {
  const { st, docs } = useHifz();
  const r = st.rv;
  const why = !x
    ? ''
    : x.k === 'new' ? 'يلي آخر ما حفظته.'
    : x.k === 'near' ? `من آخر ${nFaces(r.near.n)} حفظتها. تمر عليها كلها كل ${everyDays(nearDays(r.near))}.`
    : x.k === 'far' ? 'من محفوظك الذي طال عهدك بمراجعته.'
    : x.k === 'cyc' ? 'ورد اليوم مما رتّبته في «خططي».'
    : 'موعد أضفته بنفسك.';
  const many = !!x && x.segs.length > 1;
  const run = (f: () => void) => () => { onClose(); f(); };
  return (
    <Sheet
      open={!!x}
      onClose={onClose}
      title={x ? itemName(x, docs, r) : ''}
      foot={x ? (
        <>
          <Btn big icon="play" t="ابدأ الجلسة" onPress={run(() => openSession(itemMark(x)))} />
          <Btn soft icon="check" t={`${x.k === 'new' ? 'حفظته' : 'راجعته'} خارج التطبيق، سجّله`} onPress={run(() => void recordOutside(x).catch(() => {}))} />
          {x.k === 'far' ? <Btn soft icon="shuffle" t="اختبر نفسك في البعيد" onPress={run(() => to('quiz', { sc: 'far' }))} /> : null}
          <Link t="أزله من ورد اليوم فقط" onPress={run(() => {
            changeToday((t) => ({ ...t, skip: [...t.skip, x.key] }));
            say('أُزيل من ورد اليوم فقط', 'تراجع', () => changeToday((t) => ({ ...t, skip: t.skip.filter((k) => k !== x.key) })));
          })} />
        </>
      ) : null}
    >
      {x ? (
        <>
          {many ? null : <Txt weight="display" size={20} color={C.primaryTeal} style={{ lineHeight: 34 }}>{passages(x.segs)}</Txt>}
          <Mut>{why + (many ? ' المس موضعًا لتبدأ به.' : '')}</Mut>
          {many ? x.segs.slice(0, 12).map(([a, b]) => <Li key={a} t={passage(a, b)} d={amount(faces([[a, b]]), b - a + 1)} onPress={run(() => openSession(itemMark(x, [a, b])))} />) : null}
          {x.segs.length > 12 ? <Mut>{`و${cnt(x.segs.length - 12, 'موضع آخر', 'موضعان آخران', 'مواضع أخرى', 'موضعًا آخر')}`}</Mut> : null}
        </>
      ) : null}
    </Sheet>
  );
}

/** One ready-made portion, for a student who has something memorized and no plan. Turned down once, it does not come back. */
function OfferWard() {
  const { st, day, prefs, events } = useHifz();
  const rv = useMemo(() => template(st, st.rv, guessMode(st, events.some((e) => !e.deleted && e.kind === 'new')), 'mid'), [st, events]);
  const items = useMemo(() => previewDay({ ...st, cycles: [], sched: [] }, rv, day).items, [st, rv, day]);
  if (!anyKept(st) || prefs.noOffer || wirdOn(st.rv) || !items.length)
    return <Li icon="calendar" t="رتّب وردًا يوميًا" d="اختياري: حفظ ومراجعة بمقدار تحدده" onPress={() => to('ward')} />;
  const part = (x: PlanItem) => `${x.k === 'new' ? 'حفظ' : x.k === 'near' ? 'مراجعة القريب' : 'مراجعة'} ${amount(x.w, size(norm(x.segs)))}`;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <H3 style={{ flex: 1 }}>هل نرتّب لك وردًا يوميًا؟</H3>
        <IconBtn icon="x" size={18} label="لا أريد وردًا يوميًا" onPress={() => { setPrefs({ noOffer: true }); say('تجد الورد اليومي في «خططي» متى أردته', 'تراجع', () => setPrefs({ noOffer: false })); }} />
      </View>
      <P>{`${items.map(part).join('، و')} كل يوم، في نحو ${nTime(planMinutes(items))}.`}</P>
      <Two>
        <Btn t="اعتمده" onPress={() => void saveWird(rv, 'اعتُمد وردك. تعدّله من «خططي»').catch(() => {})} />
        <Btn soft t="عدّله أولًا" onPress={() => to('ward')} />
      </Two>
    </Card>
  );
}

const s = StyleSheet.create({
  ward: { backgroundColor: C.primaryTeal, borderRadius: 22, padding: 15, gap: 12 },
  list: { paddingVertical: 2, paddingHorizontal: 6, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 4, paddingHorizontal: 3, borderBottomWidth: 1, borderBottomColor: C.borderSand },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 58 },
  go: { minWidth: 54, backgroundColor: C.primaryTeal, borderRadius: 11, paddingVertical: 6, paddingHorizontal: 9 },
  action: { flex: 1, minHeight: 108, borderRadius: 20, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.surfaceCard, alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionIcon: { width: 50, height: 50, borderRadius: 16, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
});
