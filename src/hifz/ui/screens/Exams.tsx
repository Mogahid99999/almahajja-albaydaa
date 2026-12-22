/** «اختبارات»: every way to be asked about the Quran, what was done, and what to come back to. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { Txt } from '@/components/ui';
import { TextInput } from '@/components/ui/TextInput';

import { fonts } from '@/constants/theme';

import { READY, readyName, type Ready } from '../../data/exams';
import { TYPES, type Difficulty, type ExamType, type Question } from '../../engine/exam';
import { keptOf } from '../../engine/plan';
import { AYAH_COUNT } from '../../engine/quran';
import { faces, size, some, type Segs } from '../../engine/segs';
import { answersOf, byType, examsOf, LIMITS, markOf, MAX_LIMIT, mistakesOf, placesOf, share, type Exam, type LiveExam, type Mistake } from '../../model/exam';
import { digits, multiSegs, noMulti } from '../../model/picker';
import { amount, ar, cnt, minSec, nQuestions, passages, when } from '../../model/words';
import { endExam, say, useHifz } from '../../store';
import { examName, limitText, makeExam, redoMistakes, run, savedPairs, segsOf, startExam, startFit, startReady, tookText, TYPE_NAME } from '../exam';
import { begin, leave, to } from '../go';
import { Btn, C, Card, Chips, Empty, Fold, H3, Head, Ic, IconBtn, Li, Line, Mut, P, Page, Seg, Sheet, useFolds, type Icon } from '../kit';
import { Multi, Tray } from '../Multi';
import { useLeft } from '../useLeft';

export const percent = (f: number): string => `${ar(Math.round(f * 100))}٪`;
export const NOTE = 'يقيس الاستحضار والتمييز، ولا يغيّر محفوظك ولا تقدير قوته، ولا يغني عن التسميع على شيخ.';
const useExams = () => {
  const events = useHifz((s) => s.events);
  return useMemo(() => {
    const L = examsOf(events);
    return { L, mistakes: mistakesOf(L) };
  }, [events]);
};
const nMistakes = (n: number) => cnt(n, 'خطأ واحد', 'خطآن', 'أخطاء', 'خطأ');

/** One way in: what it is, and a word about it. */
function Tile({ icon, t, d, n, onPress }: { icon: Icon; t: string; d: string; n?: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${t}، ${d}`} style={({ pressed }) => [s.tile, pressed && { backgroundColor: C.surfaceInset }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={s.tileIcon}><Ic name={icon} size={21} color={C.accentBrass} /></View>
        {n ? <View style={s.count}><Txt size={14} weight="semibold" align="center" color={C.hintInk}>{ar(n)}</Txt></View> : null}
      </View>
      <View><Txt size={16} weight="semibold" color={C.primaryTeal} style={{ lineHeight: 27 }}>{t}</Txt><Mut>{d}</Mut></View>
    </Pressable>
  );
}

export function ExamsHome() {
  const left = useHifz((s) => s.exam);
  const { L, mistakes } = useExams();
  const fit = L.length ? 'يبدأ بما أخطأت فيه وما يحتاج تقوية' : 'عشرة أسئلة من محفوظك، من السهل إلى الأصعب';
  const repeated = mistakes.filter((m) => m.wrong > 1 && m.q.k !== 'ord');
  const places = placesOf(repeated.slice(0, 8).map((m) => m.q));
  return (
    <Page bar head={<Head title="اختبارات القرآن" onBack={leave} />}>
      {left ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ flex: 1 }}><Mut>اختبار لم يكتمل</Mut><Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{examName(left)}</Txt><Mut>{`أجبت عن ${ar(left.done.length)} من ${ar(left.L.length)}`}</Mut>{left.lim ? <Left x={left} /> : null}</View>
          <Btn t="أكمل" label={`أكمل ${examName(left)}`} onPress={() => to('exam')} style={{ flexGrow: 0 }} />
          <IconBtn icon="x" size={18} label="إنهاء الاختبار غير المكتمل" onPress={() => run(endExam().then((id) => say(id ? 'أُنهي، وحُفظت إجاباتك في السجل' : 'أُنهي الاختبار')))} />
        </Card>
      ) : null}
      <Pressable onPress={() => run(startFit())} accessibilityRole="button" accessibilityLabel={`اختبار يناسبك، ${fit}`} style={({ pressed }) => [s.hero, pressed && { opacity: 0.9 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={s.heroIcon}><Ic name="target" size={25} color={C.accentBrass} /></View>
          <View style={{ flex: 1 }}>
            <Txt weight="display" size={20} color={C.onTealPrimary} style={{ lineHeight: 34 }}>اختبار يناسبك</Txt>
            <Txt size={13.5} color={C.onTealPrimary} style={{ lineHeight: 22, opacity: 0.85 }}>{fit}</Txt>
          </View>
        </View>
        <View style={s.heroGo}><Ic name="play" size={17} color={C.primaryTeal} /><Txt size={16} weight="semibold" color={C.primaryTeal}>ابدأ</Txt></View>
      </Pressable>
      <View style={s.grid}>
        <Tile icon="edit-3" t="اختبار جديد" d="اختر ما يشمله وعدده ووقته" onPress={() => to('exam-new')} />
        <Tile icon="list" t="اختبارات جاهزة" d="للقرآن كاملًا، ولكل جزء، ولسور" onPress={() => to('exam-ready')} />
        <Tile icon="copy" t="المتشابهات" d="قارن بينها، واختبر نفسك فيها" onPress={() => to('mutashabihat')} />
        <Tile icon="rotate-ccw" t="تدرب على أخطائك" n={mistakes.length} d={mistakes.length ? `${nMistakes(mistakes.length)} لم تصححها بعد` : L.length ? 'لا أخطاء باقية' : 'تجتمع هنا بعد أول اختبار'} onPress={() => (mistakes.length ? run(redoMistakes(mistakes)) : say(L.length ? 'صححت أخطاءك كلها' : 'لا أخطاء بعد'))} />
      </View>
      <Card style={{ paddingVertical: 2 }}>
        <Li bare icon="clock" t="سجل الاختبارات" d={L.length ? `${cnt(L.length, 'اختبار واحد', 'اختباران', 'اختبارات', 'اختبارًا')}، آخرها ${when(L[L.length - 1].e.day, useHifz.getState().day)}` : 'لا اختبارات بعد'} onPress={() => to('exam-log')} />
      </Card>
      {some(places) ? (
        <Card>
          <H3>يتكرر خطؤك هنا</H3>
          <P>{passages(places)}</P>
          <Btn soft t="راجع هذه المواضع" onPress={() => begin('review', places)} />
        </Card>
      ) : null}
      <Mut>{NOTE}</Mut>
    </Page>
  );
}

/** The time left, as text: the clock goes on while the student is elsewhere. */
function Left({ x }: { x: LiveExam }) {
  const left = useLeft(x);
  return <Mut>{`بقي من الوقت ${minSec(left ?? 0)}`}</Mut>;
}
function Timing({ lim, onPick, ...fold }: { lim?: number; onPick: (lim?: number) => void; open: boolean; onToggle: () => void }) {
  /** What is being written, null while one of the ready ones is chosen. A number that cannot be used leaves the last one as it was. */
  const [own, setOwn] = useState<string | null>(null);
  const write = (t: string) => {
    const x = digits(t).replace(/\D/g, '').slice(0, 3);
    setOwn(x);
    if (+x >= 1 && +x <= MAX_LIMIT) onPick(+x);
  };
  const bad = own !== null && !(+own >= 1 && +own <= MAX_LIMIT);
  return (
    <Fold t="الوقت" d={limitText(lim)} {...fold}>
      {() => (
        <>
          <Chips L={[[0, 'بلا وقت محدد'] as const, ...LIMITS.map((x) => [x, limitText(x)] as const), [-1, 'وقت آخر'] as const]} on={(x) => (own !== null ? x === -1 : x === (lim ?? 0))}
            onPick={(x) => (x === -1 ? write(String(lim ?? 20)) : (setOwn(null), onPick(x || undefined)))} />
          {own !== null ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TextInput value={ar(own)} onChangeText={write} onBlur={() => bad && setOwn(String(lim ?? 20))} keyboardType="number-pad" maxLength={3} selectTextOnFocus accessibilityLabel="عدد الدقائق" style={s.minutes} />
              <Mut style={{ flex: 1 }}>{`دقيقة${bad ? `. اكتب عددًا من ١ إلى ${ar(MAX_LIMIT)}` : ''}`}</Mut>
            </View>
          ) : null}
          {lim ? <Mut>يمضي الوقت وإن خرجت من التطبيق، ويُسلَّم الاختبار عند انتهائه. ولا أثر للسرعة في النتيجة.</Mut> : null}
        </>
      )}
    </Fold>
  );
}

// ── «اختبار جديد» ──
type Scope = 'mine' | 'all' | 'pick' | 'sv' | 'bad';
const COUNTS = [5, 10, 20, 30, 50] as const;
const LEVELS: readonly (readonly [Difficulty, string])[] = [['grow', 'تدريجي'], [1, 'سهل'], [2, 'متوسط'], [3, 'متقدم']];
export function ExamNew() {
  const { ty } = useLocalSearchParams<{ ty?: string }>();
  const similar = ty === 'mt';
  const st = useHifz((s) => s.st);
  const docs = useHifz((s) => s.docs);
  const { mistakes } = useExams();
  const K = useMemo(() => keptOf(st), [st]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const saved = useMemo(savedPairs, [docs]);
  const [sc, setSc] = useState<Scope>(some(K) ? 'mine' : similar ? 'all' : 'pick');
  const [multi, setMulti] = useState(noMulti);
  const [n, setN] = useState<number>(10);
  const [types, setTypes] = useState<readonly ExamType[]>(similar ? ['mt'] : TYPES);
  const [level, setLevel] = useState<Difficulty>('grow');
  const [lim, setLim] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [few, setFew] = useState<Question[] | null>(null);
  const folds = useFolds();
  const wrong = useMemo(() => [...new Set(mistakes.filter((m) => m.q.k !== 'ord' && (!similar || m.q.k.startsWith('mt'))).map((m) => m.q.g))], [mistakes, similar]);
  const scope: Segs = sc === 'all' ? [[0, AYAH_COUNT - 1]] : sc === 'mine' ? K : sc === 'pick' ? multiSegs(multi) : segsOf(sc === 'sv' ? saved.flat() : wrong);
  const ready = some(scope) && types.length > 0 && !busy;
  const open = (L: Question[]) => run(startExam(similar ? 'mt' : 'new', L, { lim, lv: level, replace: true }));
  const start = () => {
    setBusy(true);
    const made = makeExam({ scope, types, level, n, touch: similar, pairs: sc === 'sv' ? saved : undefined });
    run(made.then((L) => (L.length < n ? setFew(L) : open(L))).finally(() => setBusy(false)));
  };
  const flip = (t: ExamType) => setTypes(types.includes(t) ? types.filter((x) => x !== t) : TYPES.filter((x) => x === t || types.includes(x)));
  const scopes: [Scope, string][] = [
    ...(some(K) ? [['mine', 'ما أحفظه'] as [Scope, string]] : []),
    ['pick', 'أجزاء أو سور أختارها'], ['all', 'القرآن كاملًا'],
    ...(saved.length ? [['sv', 'متشابهات حفظتها للمراجعة'] as [Scope, string]] : []),
    ...(wrong.length ? [['bad', 'ما أخطأت فيه'] as [Scope, string]] : []),
  ];
  return (
    <View style={{ flex: 1 }}>
      <Page head={<Head title={similar ? 'اختبار المتشابهات' : 'اختبار جديد'} onBack={leave} />} foot={<Btn big off={!ready} t="ابدأ الاختبار" onPress={start} />}>
        <H3>ماذا يشمل؟</H3>
        <Chips L={scopes} on={(k) => k === sc} onPick={setSc} />
        {sc === 'pick' ? <><Tray o={multi} onChange={(f) => setMulti(f)} /><Multi o={multi} onChange={(f) => setMulti(f)} /></> : sc === 'mine' ? <Mut>{amount(faces(K), size(K))}</Mut> : null}
        <H3>كم سؤالًا؟</H3>
        <Chips L={COUNTS.map((x) => [x, ar(x)] as const)} on={(x) => x === n} onPick={setN} />
        {similar ? null : (
          <Fold t="أنواع الأسئلة" d={types.length === TYPES.length ? 'كل الأنواع' : types.length ? types.map((t) => TYPE_NAME[t]).join('، ') : 'اختر نوعًا واحدًا على الأقل'} {...folds.is('ty')}>
            {() => <Chips L={TYPES.map((t) => [t, TYPE_NAME[t]] as const)} on={(t) => types.includes(t)} onPick={flip} />}
          </Fold>
        )}
        <Fold t="الصعوبة" d={level === 'grow' ? 'تدريجي: يبدأ بالسهل ثم يصعب' : LEVELS.find(([k]) => k === level)![1]} {...folds.is('lv')}>
          {() => <Chips L={LEVELS} on={(k) => k === level} onPick={setLevel} />}
        </Fold>
        <Timing lim={lim} onPick={setLim} {...folds.is('tm')} />
        <Mut>يعمل دون إنترنت. إن خرجت أكملت من حيث توقفت.</Mut>
      </Page>
      <Sheet open={!!few} onClose={() => setFew(null)} title={few?.length ? `يكفي هذا لـ${few.length === 1 ? 'سؤال واحد' : few.length === 2 ? 'سؤالين' : nQuestions(few.length)}` : 'لا أسئلة هنا'}>
        <P>{few?.length ? 'ما اخترته لا يتسع لعدد أكبر من الأسئلة الصحيحة. ابدأ بها، أو وسّع ما يشمله الاختبار.' : 'لا يمكن بناء سؤال صحيح مما اخترته. وسّع ما يشمله الاختبار، أو أضف أنواعًا أخرى.'}</P>
        {few?.length ? <Btn big t="ابدأ بها" onPress={() => { const L = few; setFew(null); open(L); }} /> : null}
        <Btn soft t="غيّر اختياري" onPress={() => setFew(null)} />
      </Sheet>
    </View>
  );
}

// ── «اختبارات جاهزة» ──
export function ExamReady() {
  const { L } = useExams();
  const [t, setT] = useState<Ready['t']>('all');
  const [lim, setLim] = useState<number>();
  const off = useHifzFlagsStore((s) => s.admin.off.exam);
  const folds = useFolds();
  const last = new Map(L.filter(({ x }) => x.t).map((x) => [x.x.t!, x]));
  return (
    <Page bar head={<Head title="اختبارات جاهزة" onBack={leave} />}>
      <Seg L={[['all', 'القرآن كاملًا'], ['juz', 'أجزاء'], ['sura', 'سور']]} v={t} onPick={setT} />
      <Timing lim={lim} onPick={setLim} {...folds.is('tm')} />
      <View>
        {READY.filter((x) => x.t === t && !off.includes(x.id)).map((x) => {
          const was = last.get(x.id);
          const m = was && markOf(was.x);
          return <Li key={x.id} t={readyName(x)} d={m ? `${nQuestions(x.q.length)}، وآخر نتيجة ${ar(m.ok)} من ${ar(m.n)}` : nQuestions(x.q.length)} onPress={() => run(startReady(x, lim))} />;
        })}
      </View>
      <Mut>أسئلتها ثابتة، فتقارن نتيجتك بنتيجتك السابقة. نصها من المصحف المعتمد.</Mut>
    </Page>
  );
}

// ── «سجل الاختبارات» ──
const BARS = 12;
export function ExamLog() {
  const day = useHifz((s) => s.day);
  const { L, mistakes } = useExams();
  const [shown, setShown] = useState(30);
  const types = useMemo(() => byType(L.slice(-10).flatMap(({ x }) => answersOf(x))), [L]);
  const weak = [...types].filter((x) => x.n >= 5).sort((a, b) => a.ok / a.n - b.ok / b.n)[0];
  return (
    <Page bar head={<Head title="سجل الاختبارات" onBack={leave} />}>
      {L.length > 1 ? (
        <Card>
          <H3>تقدمك</H3>
          <Trend L={L.slice(-BARS)} />
          {types.map((x) => <Line key={x.t} t={TYPE_NAME[x.t]} v={percent(x.ok / x.n)} />)}
          <Mut>{`من آخر ${cnt(Math.min(10, L.length), 'اختبار', 'اختبارين', 'اختبارات', 'اختبارًا')}.${weak && weak.ok / weak.n < 0.8 ? ` أولى ما تتدرب عليه: ${TYPE_NAME[weak.t]}.` : ''}`}</Mut>
        </Card>
      ) : null}
      {mistakes.length ? <Btn soft icon="rotate-ccw" t="تدرب على أخطائك" onPress={() => run(redoMistakes(mistakes as Mistake[]))} /> : null}
      <View>
        {[...L].reverse().slice(0, shown).map(({ e, x }) => {
          const m = markOf(x);
          return <Li key={e.id} t={examName(x)} d={`${when(e.day, day)} · أصبت في ${ar(m.ok)} من ${ar(m.n)}${m.none && !x.out ? ' · لم يكتمل' : ''} · ${tookText(e)}`} onPress={() => to('exam-result', { id: e.id })} />;
        })}
      </View>
      {L.length > shown ? <Btn soft t="اعرض المزيد" onPress={() => setShown(shown + 30)} /> : null}
      {L.length ? null : <Empty t="لا اختبارات بعد." />}
    </Page>
  );
}
/** The last exams, oldest on the right, as the eye reads. */
function Trend({ L }: { L: Exam[] }) {
  const all = L.map(({ x }) => share(markOf(x)));
  return (
    <View accessible accessibilityLabel={`نتائج آخر الاختبارات، من الأقدم: ${all.map(percent).join('، ')}`} style={s.trend}>
      {all.map((f, i) => (
        <View key={L[i].e.id} style={{ flex: 1, maxWidth: 34, alignItems: 'center', gap: 2 }}>
          <View style={{ width: '70%', height: Math.max(3, 60 * f), borderRadius: 4, backgroundColor: i === all.length - 1 ? C.primaryTeal : C.primaryTeal600, opacity: i === all.length - 1 ? 1 : 0.45 }} />
          <Txt size={11} align="center" color={C.textMuted} numberOfLines={1} style={{ alignSelf: 'stretch' }}>{ar(Math.round(f * 100))}</Txt>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  minutes: { width: 84, minHeight: 48, borderRadius: 13, borderWidth: 1.5, borderColor: C.primaryTeal600, backgroundColor: C.field, textAlign: 'center', fontSize: 20, fontFamily: fonts.bodySemibold, color: C.primaryTeal, paddingVertical: 0 },
  trend: { flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 2 },
  hero: { backgroundColor: C.primaryTeal, borderRadius: 22, padding: 15, gap: 14 },
  heroIcon: { width: 50, height: 50, borderRadius: 16, backgroundColor: C.primaryTeal600, alignItems: 'center', justifyContent: 'center' },
  heroGo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 15, backgroundColor: C.accentBrass },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '46%', minHeight: 132, borderRadius: 20, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.surfaceCard, padding: 13, gap: 10 },
  tileIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 8, backgroundColor: C.hint, justifyContent: 'center' },
});
