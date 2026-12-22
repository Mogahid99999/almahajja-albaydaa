/** Random places: an ayah appears, the student goes on from memory, uncovers and compares. The text stays on the phone's own pages. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Txt } from '@/components/ui';
import { FONT_LEVELS } from '@/mushaf/store';
import { useQuranText } from '@/mushaf/text';

import { newId } from '../../engine/events';
import { keptOf } from '../../engine/plan';
import { juzOf, suraOf } from '../../engine/quran';
import { both, some } from '../../engine/segs';
import { COUNTS, farOf, nearOf, places, scopePool, shuffled, type Place, type Scope } from '../../model/random';
import { anyKept, stepIn } from '../../model/wird';
import { ar, ayahName, juzSeg, nAyat, nAyatObj, nOf, nSpots, suraName } from '../../model/words';
import { act, noteOf, say, spotsOf, stumbled, useHifz } from '../../store';
import { Ayat, Opening } from '../ayah';
import { leave, to } from '../go';
import { Btn, C, Card, Chips, H3, Head, Hint, Link, Mut, P, Page, Row, Select, Step, Two, useBack } from '../kit';
import { NoteLine, NoteSheet, toggleStumble } from '../notes';
import { useHafsFont } from '../useMushaf';
import { TopBar } from './Session';

const RATED = [[3, 'أتقنتها'], [2, 'ترددت'], [1, 'لم أستحضرها']] as const;
type Run = { L: Place[]; r: number[]; shown: number; t0: number };
/** Left half-way: the toast brings it back. */
let left: Run | null = null;

export default function Random() {
  const { sc: asked } = useLocalSearchParams<{ sc?: Scope }>();
  const { st, docs } = useHifz();
  const font = useHafsFont();
  const { text } = useQuranText();
  const [run, setRun] = useState<Run | null>(() => {
    const x = left;
    left = null;
    return x;
  });
  const [near, far, K] = useMemo(() => [nearOf(st), farOf(st), keptOf(st)], [st]);
  const [sc, setSc] = useState<Scope>(() => (some(far) && (asked === 'far' || some(near)) ? 'far' : 'all'));
  const [count, setCount] = useState(5);
  const [ahead, setAhead] = useState(3);
  const juz = useMemo(() => Array.from({ length: 30 }, (_, i) => i + 1).filter((j) => some(both(K, [juzSeg(j)]))), [K]);
  const [j, setJ] = useState<number>(() => juz[0] ?? 1);
  const weak = useMemo(() => spotsOf(docs).filter((x) => x.stumble).map((x) => x.g), [docs]);
  const L = useMemo(() => places(st, scopePool(st, sc, j, weak), sc === 'weak', ahead), [st, sc, j, weak, ahead]);
  const begin = () => setRun({ L: shuffled(L).slice(0, count), r: [], shown: 0, t0: Date.now() });

  const back = () => {
    leave();
    if (run && run.r.length < run.L.length) say('لم يُسجّل الاختبار لأنه لم يكتمل', 'أكمله', () => { left = run; to('quiz'); });
  };
  useBack(back);
  if (run && run.r.length < run.L.length) return <Ask run={run} setRun={setRun} onClose={back} text={font ? text : null} />;
  if (run) return <Result run={run} again={L.length ? begin : undefined} text={text} />;

  const scopes: [Scope, string][] = [...(some(near) && some(far) ? ([['far', 'البعيد'], ['near', 'القريب']] as [Scope, string][]) : []), ['all', 'كل محفوظي'], ['juz', 'جزء بعينه'], ['weak', 'مواضع التعثر']];
  return (
    <Page head={<Head title="اختبار في مواضع عشوائية" onBack={back} />} foot={<Btn big off={!L.length} t="ابدأ الاختبار" onPress={begin} />}>
      <P>تظهر لك آية من محفوظك، فتكمل ما بعدها، ثم تكشف وتقارن وتقيّم نفسك.</P>
      <Card>
        <H3>من أين؟</H3>
        <Chips L={scopes} on={(k) => k === sc} onPick={setSc} />
        {sc === 'juz' && juz.length ? <Select label="الجزء" n={juz.length} v={Math.max(0, juz.indexOf(j))} text={(i) => `الجزء ${ar(juz[i])}`} onPick={(i) => setJ(juz[i])} /> : null}
        {sc === 'far' ? <Mut>كل ما تحفظه إلا ما حفظته قريبًا.</Mut> : null}
      </Card>
      <Card>
        <Row t="المواضع"><Step name="عدد المواضع" v={nSpots(count)} onStep={(d) => setCount(stepIn(COUNTS, count, d))} /></Row>
        <Row t="تكمل بعده"><Step name="عدد الآيات" v={nAyat(ahead)} onStep={(d) => setAhead(Math.min(10, Math.max(1, ahead + d)))} /></Row>
      </Card>
      {!L.length ? <Hint t={anyKept(st) ? 'لا شيء في هذا الاختيار.' : 'لا محفوظ لك بعد. أضف ما تحفظه من «محفوظي».'} /> : L.length < count ? <Mut>{`المتاح هنا ${nSpots(L.length)}، كل موضع من صفحة.`}</Mut> : null}
    </Page>
  );
}

function Ask({ run, setRun, onClose, text }: { run: Run; setRun: (r: Run) => void; onClose: () => void; text: readonly string[] | null }) {
  const { bottom } = useSafeAreaInsets();
  const size = useHifz((h) => h.prefs.size);
  const scroll = useRef<ScrollView>(null);
  const i = run.r.length;
  const { g, n } = run.L[i];
  const all = run.shown >= n;
  const rate = (v: number) => {
    const r = [...run.r, v];
    setRun({ ...run, r, shown: 0 });
    if (r.length < run.L.length) return;
    const { day } = useHifz.getState();
    const good = r.filter((x) => x === 3).length;
    void act({ events: [{ id: newId(), day, kind: 'random', n: r.length, note: `أتقنت ${ar(good)} من ${ar(r.length)}`, dur: Math.max(1, Math.round((Date.now() - run.t0) / 1000)), edited_at: 0 }] }).catch(() => {});
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <TopBar title={`الموضع ${ar(i + 1)} من ${ar(run.L.length)}`} sub={`الجزء ${ar(juzOf(g) + 1)}`} onClose={onClose} closeLabel="الخروج من الاختبار" />
      <ScrollView key={i} ref={scroll} onContentSizeChange={() => run.shown && scroll.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 12 }}>
        {text ? <Ayat text={text} from={g} to={g + run.shown} level={FONT_LEVELS[size + 1]} /> : null}
      </ScrollView>
      <View style={[s.dock, { paddingBottom: 10 + bottom }]}>
        <Txt size={15.5} weight="semibold" align="center" accessibilityLiveRegion="polite">{all ? 'كيف كان حفظك؟' : `أكمل ${nAyatObj(n - run.shown)} بعدها من حفظك`}</Txt>
        {run.shown ? <Mut align="center">{`${suraName(suraOf(g))}، من الآية ${ar(nOf(g))}`}</Mut> : null}
        <Two>
          <Btn soft off={all} t="اكشف آية" onPress={() => setRun({ ...run, shown: run.shown + 1 })} />
          <Btn soft off={all} t="اكشفها كلها" onPress={() => setRun({ ...run, shown: n })} />
        </Two>
        <View style={{ flexDirection: 'row', gap: 7 }}>{RATED.map(([v, t]) => <Btn key={v} t={t} onPress={() => rate(v)} style={{ flex: 1, paddingHorizontal: 6 }} />)}</View>
      </View>
    </View>
  );
}

function Result({ run, again, text }: { run: Run; again?: () => void; text: readonly string[] | null }) {
  const docs = useHifz((h) => h.docs);
  const [at, setAt] = useState<number | null>(null);
  const weak = run.L.filter((_, i) => run.r[i] < 3);
  return (
    <View style={{ flex: 1 }}>
      <Page head={<Head title="نتيجة اختبارك" onBack={leave} />} foot={<><Btn big t="تم" onPress={leave} />{again ? <Link t="اختبار آخر" onPress={again} /> : null}</>}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {RATED.map(([v, t]) => (
            <View key={v} style={s.score} accessible accessibilityLabel={`${t}: ${ar(run.r.filter((x) => x === v).length)}`}>
              <Txt weight="display" size={26} color={C.primaryTeal} style={{ lineHeight: 42 }}>{ar(run.r.filter((x) => x === v).length)}</Txt>
              <Mut align="center">{t}</Mut>
            </View>
          ))}
        </View>
        <Mut align="center">هذا تقييمك لنفسك، ولا يغيّر تقدير قوة الحفظ.</Mut>
        {weak.map(({ g }) => {
          const note = noteOf(docs, g);
          return (
            <Card key={g}>
              <Mut>{ayahName(g)}</Mut>
              <Opening text={text} g={g} />
              {note ? <NoteLine note={note} /> : null}
              <Two>
                <Btn soft t={stumbled(docs, g) ? 'أزل علامة التعثر' : 'علّمه موضع تعثر'} onPress={() => toggleStumble(g, true)} />
                <Btn soft t={note ? 'عدّل الملاحظة' : 'أضف ملاحظة'} onPress={() => setAt(g)} />
              </Two>
            </Card>
          );
        })}
      </Page>
      <NoteSheet g={at} onClose={() => setAt(null)} />
    </View>
  );
}
const s = StyleSheet.create({
  dock: { backgroundColor: C.bgSandRaised, borderTopWidth: 1, borderTopColor: C.borderSand, paddingHorizontal: 12, paddingTop: 10, gap: 8 },
  score: { flex: 1, alignItems: 'center', backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 16, paddingVertical: 8 },
});
