/** What is recorded: memorized passages, stumbles and notes, and the sessions. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/BottomNavBar';
import { Txt } from '@/components/ui';
import { useMiniPlayerPad } from '@/hooks/useMiniPlayerPad';
import { useQuranText } from '@/mushaf/text';

import type { HifzEvent } from '../../engine/events';
import { lastSeen, levelOf } from '../../engine/metrics';
import { keptOf } from '../../engine/plan';
import { suraOf } from '../../engine/quran';
import { faces, size, type Seg as Range } from '../../engine/segs';
import { workedOn } from '../../model/day';
import { amount, ar, ayahName, dayDate, dayName, LEVELS, minSec, nAyat, nMin, nQuestions, nSpots, nTimes, passage, passages, suraSeg, when } from '../../model/words';
import { recordingOf, savedOf } from '../../recording';
import { RecBox, RecFolder } from '../../recording/ui';
import { actWithUndo, setDoc, spotsOf, useHifz } from '../../store';
import { Opening } from '../ayah';
import { askPick, begin, leave, to } from '../go';
import { Btn, C, Card, Empty, Head, Li, Line, Link, Mut, Page, Seg, Sheet, Two, type Icon } from '../kit';
import { NoteLine, NoteSheet } from '../notes';
import { removeKept } from '../ward';
import { doneText } from './Today';

// ── «ما سجّلته» ──
export function Ranges() {
  const { st, day } = useHifz();
  const [open, setOpen] = useState<{ r: Range; learn: boolean } | null>(null);
  const L = useMemo(
    () => [...keptOf(st).map((r) => ({ r, learn: false })), ...st.ranges.filter((r) => r.st === 'learn').map((r) => ({ r: [r.a, r.b] as Range, learn: true }))].sort((x, y) => x.r[0] - y.r[0]),
    [st],
  );
  const r = open?.r;
  const seen = r ? lastSeen(st, ...r) : null;
  const go = (f: () => void) => () => { setOpen(null); f(); };
  return (
    <View style={{ flex: 1 }}>
      <Page bar head={<Head title="ما سجّلته" onBack={leave} />}>
        {L.map((x) => <Li key={`${x.r[0]}${x.learn}`} t={passage(...x.r)} d={x.learn ? 'قيد الحفظ' : `${LEVELS[levelOf(st, ...x.r)]} · ${amount(faces([x.r]), size([x.r]))}`} onPress={() => setOpen(x)} />)}
        {L.length ? null : <Empty t="لم تسجّل محفوظًا بعد." />}
        <Btn soft icon="plus" t="أضف ما تحفظه" onPress={() => to('own')} />
      </Page>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={r ? passage(...r) : ''} foot={r ? <Link bad t="أزله من محفوظي" onPress={go(() => void removeKept([r]).catch(() => {}))} /> : null}>
        {r && open ? (
          <>
            <Mut>{open.learn ? 'قيد الحفظ' : `${LEVELS[levelOf(st, ...r)]} (تقدير)${seen === null ? '' : ` · أقدم مراجعة فيه ${when(seen, day)}`}`}</Mut>
            <Btn big t={open.learn ? 'أكمل حفظه' : 'راجعه الآن'} onPress={go(() => begin(open.learn ? 'new' : 'review', [r]))} />
            <Btn soft t="سمّعه" onPress={go(() => begin('test', [r]))} />
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

// ── «التعثر والملاحظات» ──
export function Spots() {
  const docs = useHifz((s) => s.docs);
  const { text } = useQuranText();
  const [f, setF] = useState<'all' | 'st' | 'nt'>('all');
  const [at, setAt] = useState<number | null>(null);
  const all = useMemo(() => spotsOf(docs).reverse().sort((x, y) => y.d - x.d), [docs]);
  const st = all.filter((x) => x.stumble);
  const nt = all.filter((x) => x.note);
  const L = f === 'all' ? all : f === 'st' ? st : nt;
  return (
    <View style={{ flex: 1 }}>
      <Page bar head={<Head title="التعثر والملاحظات" onBack={leave} />}>
        {all.length ? <Seg L={[['all', 'الكل'], ['st', `تعثر (${ar(st.length)})`], ['nt', `ملاحظات (${ar(nt.length)})`]]} v={f} onPick={setF} /> : null}
        {L.slice(0, 60).map((x) => {
          const [a, b] = suraSeg(suraOf(x.g));
          return (
            <Card key={x.g}>
              <Mut>{ayahName(x.g)}{x.stumble ? <Txt size={13} weight="semibold" color={C.bad}>{'  ·  موضع تعثر'}</Txt> : null}</Mut>
              <Opening text={text} g={x.g} />
              {x.note ? <NoteLine note={x.note} /> : null}
              <Two>
                <Btn t="راجعه" label={`راجع ${ayahName(x.g)}`} onPress={() => begin('review', [[Math.max(a, x.g - 2), Math.min(b, x.g + 2)]])} />
                <Btn soft t={x.note ? 'عدّل الملاحظة' : 'أضف ملاحظة'} onPress={() => setAt(x.g)} />
              </Two>
              {x.stumble ? <Link t="ثبت عندي، أزل علامة التعثر" onPress={() => void actWithUndo(setDoc('stumble', String(x.g), null), `أُزيلت علامة التعثر${x.note ? '، وبقيت الملاحظة' : ''}`).catch(() => {})} /> : null}
            </Card>
          );
        })}
        {L.length ? null : <Empty t={all.length ? 'لا شيء هنا.' : 'لا مواضع ولا ملاحظات. المس رقم أي آية أثناء الجلسة لتكتب عليها.'} />}
        {L.length > 60 ? <Mut>{`يظهر أحدث ${ar(60)} من ${ar(L.length)}.`}</Mut> : null}
        <Btn soft icon="plus" t="أضف ملاحظة على آية" onPress={() => askPick({ k: 'note', onPick: (p) => setAt(p[0][0]) })} />
      </Page>
      <NoteSheet g={at} onClose={() => setAt(null)} />
    </View>
  );
}

// ── «جلساتي» ──
const KINDS: Partial<Record<HifzEvent['kind'], { t: string; icon: Icon }>> = {
  new: { t: 'حفظ', icon: 'book-open' }, review: { t: 'مراجعة', icon: 'rotate-ccw' }, test: { t: 'تسميع', icon: 'mic' },
  random: { t: 'اختبار مواضع', icon: 'shuffle' }, quiz: { t: 'اختبار متشابهات', icon: 'copy' }, external: { t: 'خارج التطبيق', icon: 'check' },
};
const RATED = ['لم تقيّمها', 'احتجت إلى النص كثيرًا', 'تعثرت في مواضع', 'بسهولة'];
const length = (e: HifzEvent) => (e.kind === 'external' ? 'خارج التطبيق' : nMin(Math.round((e.dur ?? 0) / 60)));

export function Log() {
  const { events, day, recs } = useHifz();
  const { f } = useLocalSearchParams<{ f?: string }>();
  const { bottom } = useSafeAreaInsets();
  const mini = useMiniPlayerPad();
  const [tab, setTab] = useState<'all' | 'rec'>(f === 'rec' ? 'rec' : 'all');
  const [e, setE] = useState<HifzEvent | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const R = useMemo(() => savedOf(recs), [recs]);
  const r = R.find((x) => x.id === at) ?? null;
  const L = useMemo(() => events.filter((x) => !x.deleted && KINDS[x.kind]).sort((x, y) => y.day - x.day || (x.id < y.id ? 1 : -1)), [events]);
  const segs = e ? workedOn(e) : [];
  const right = e?.quiz?.filter((q) => q.ok).length ?? 0;
  const go = (k: 'review' | 'test') => () => { setE(null); begin(k, segs); };
  return (
    <View style={{ flex: 1, backgroundColor: C.bgSand }}>
      <Head title="جلساتي وتسجيلاتي" onBack={leave} />
      <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}><Seg L={[['all', 'كل الجلسات'], ['rec', `تسجيلاتي${R.length ? ` (${ar(R.length)})` : ''}`]]} v={tab} onPick={setTab} /></View>
      {tab === 'rec' ? (
        <FlatList
          data={R}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: bottom + BOTTOM_NAV_CLEARANCE + mini + 20 }}
          ListHeaderComponent={<View style={{ gap: 8, paddingBottom: 8 }}><Mut>تسجيلاتك في هذا الهاتف وحده، ولا تُرفع إلى أي مكان.</Mut><RecFolder /></View>}
          ListEmptyComponent={<Empty t="لا تسجيلات بعد. تجد «سجّل صوتي» عند التسميع." />}
          renderItem={({ item: x }) => <Li icon="mic" t={passage(x.a, x.b)} d={`${when(x.day, day)} · ${minSec(x.seconds)}`} onPress={() => setAt(x.id)} />}
        />
      ) : <FlatList
        data={L}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: bottom + BOTTOM_NAV_CLEARANCE + mini + 20 }}
        ListEmptyComponent={<Empty t="لا جلسات بعد." />}
        renderItem={({ item: x }) => <Li icon={KINDS[x.kind]!.icon} t={doneText(x)} d={`${when(x.day, day)} · ${length(x)}${recordingOf(recs, x.id) ? ' · فيها تسجيل' : ''}`} onPress={() => (x.exam ? to('exam-result', { id: x.id }) : setE(x))} />}
      />}
      <Sheet open={!!r} onClose={() => setAt(null)} title={r ? passage(r.a, r.b) : ''}>
        {r ? <><Mut>{`${dayName(r.day)}، ${dayDate(r.day)}`}</Mut><RecBox r={r} onGone={() => setAt(null)} /></> : null}
      </Sheet>
      <Sheet open={!!e} onClose={() => setE(null)} title={e ? (segs.length ? passages(segs) : KINDS[e.kind]!.t) : ''} foot={segs.length ? <><Btn big t="راجعه الآن" onPress={go('review')} /><Btn soft t="سمّعه" onPress={go('test')} /></> : <Btn t="تم" onPress={() => setE(null)} />}>
        {e ? R.filter((x) => x.event_id === e.id).map((x) => <RecBox key={x.id} r={x} onGone={() => setE(null)} />) : null}
        {e ? (
          <View>
            <Line t="النوع" v={KINDS[e.kind]!.t} />
            {segs.length ? <Line t="الآيات" v={nAyat(size(segs))} /> : null}
            {e.kind === 'random' ? <Line t="المواضع" v={nSpots(e.n ?? 0)} /> : null}
            {e.quiz ? <Line t="الأسئلة" v={`${nQuestions(e.quiz.length)}، أصبت في ${ar(right)}`} /> : null}
            <Line t="التاريخ" v={`${dayName(e.day)}، ${dayDate(e.day)}`} />
            <Line t="مدة الجلسة" v={length(e)} />
            {segs.length && e.kind !== 'external' ? <Line t="تقييمك" v={RATED[e.self ?? 0]} /> : null}
            {e.rp ? <Line t="التكرار" v={nTimes(e.rp)} /> : null}
            {e.note ? <Line t="ملاحظتك" v={e.note} /> : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
