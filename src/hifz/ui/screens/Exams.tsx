/** «اختبارات»: every way to be asked about the Quran, what was done, and what to come back to. */
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';

import { READY, readyName, type Ready } from '../../data/exams';
import { TYPES, type Difficulty, type ExamType, type Question } from '../../engine/exam';
import { keptOf } from '../../engine/plan';
import { AYAH_COUNT } from '../../engine/quran';
import { faces, size, some, type Segs } from '../../engine/segs';
import { answersOf, byType, examsOf, markOf, mistakesOf, placesOf, share, type Exam, type Mistake } from '../../model/exam';
import { multiSegs, noMulti } from '../../model/picker';
import { amount, ar, cnt, nQuestions, passages, when } from '../../model/words';
import { endExam, say, useHifz } from '../../store';
import { examName, makeExam, redoMistakes, run, savedPairs, segsOf, startExam, startFit, startReady, TYPE_NAME } from '../exam';
import { begin, leave, to } from '../go';
import { Btn, C, Card, Chips, Empty, Fold, H3, Head, IconBtn, Li, Line, Mut, P, Page, Seg, Sheet, useFolds } from '../kit';
import { Multi, Tray } from '../Multi';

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

export function ExamsHome() {
  const left = useHifz((s) => s.exam);
  const { L, mistakes } = useExams();
  const repeated = mistakes.filter((m) => m.wrong > 1 && m.q.k !== 'ord');
  const places = placesOf(repeated.slice(0, 8).map((m) => m.q));
  return (
    <Page bar head={<Head title="اختبارات القرآن" onBack={leave} />}>
      {left ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <View style={{ flex: 1 }}><Mut>اختبار لم يكتمل</Mut><Txt size={15.5} weight="semibold" style={{ lineHeight: 25 }}>{examName(left)}</Txt><Mut>{`أجبت عن ${ar(left.done.length)} من ${ar(left.L.length)}`}</Mut></View>
          <Btn t="أكمل" label={`أكمل ${examName(left)}`} onPress={() => to('exam')} style={{ flexGrow: 0 }} />
          <IconBtn icon="x" size={18} label="إنهاء الاختبار غير المكتمل" onPress={() => run(endExam().then((id) => say(id ? 'أُنهي، وحُفظت إجاباتك في السجل' : 'أُنهي الاختبار')))} />
        </Card>
      ) : null}
      <View>
        <Li icon="edit-3" t="اختبار جديد" d="اختر ما يشمله ونوع أسئلته وعددها" onPress={() => to('exam-new')} />
        <Li icon="target" t="اختبار يناسبك" d={L.length ? 'يبدأ بما أخطأت فيه وما يحتاج تقوية' : 'عشرة أسئلة من محفوظك، من السهل إلى الأصعب'} onPress={() => run(startFit())} />
        <Li icon="list" t="اختبارات جاهزة" d="للقرآن كاملًا، ولكل جزء، ولسور" onPress={() => to('exam-ready')} />
        <Li icon="copy" t="المتشابهات" d="قارن بينها، واختبر نفسك فيها" onPress={() => to('mutashabihat')} />
        <Li icon="rotate-ccw" t="تدرب على أخطائك" d={mistakes.length ? `${nMistakes(mistakes.length)} لم تصححها بعد` : L.length ? 'لا أخطاء باقية' : 'تجتمع هنا بعد أول اختبار'} onPress={() => (mistakes.length ? run(redoMistakes(mistakes)) : say(L.length ? 'صححت أخطاءك كلها' : 'لا أخطاء بعد'))} />
        <Li icon="clock" t="سجل الاختبارات" d={L.length ? `${cnt(L.length, 'اختبار واحد', 'اختباران', 'اختبارات', 'اختبارًا')}، آخرها ${when(L[L.length - 1].e.day, useHifz.getState().day)}` : 'لا اختبارات بعد'} onPress={() => to('exam-log')} />
      </View>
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
  const [busy, setBusy] = useState(false);
  const [few, setFew] = useState<Question[] | null>(null);
  const folds = useFolds();
  const wrong = useMemo(() => [...new Set(mistakes.filter((m) => m.q.k !== 'ord' && (!similar || m.q.k.startsWith('mt'))).map((m) => m.q.g))], [mistakes, similar]);
  const scope: Segs = sc === 'all' ? [[0, AYAH_COUNT - 1]] : sc === 'mine' ? K : sc === 'pick' ? multiSegs(multi) : segsOf(sc === 'sv' ? saved.flat() : wrong);
  const ready = some(scope) && types.length > 0 && !busy;
  const open = (L: Question[]) => run(startExam(similar ? 'mt' : 'new', L, undefined, true));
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
        <Mut>لا وقت محددًا، ويعمل دون إنترنت. إن خرجت أكملت من حيث توقفت.</Mut>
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
  const last = new Map(L.filter(({ x }) => x.t).map((x) => [x.x.t!, x]));
  return (
    <Page bar head={<Head title="اختبارات جاهزة" onBack={leave} />}>
      <Seg L={[['all', 'القرآن كاملًا'], ['juz', 'أجزاء'], ['sura', 'سور']]} v={t} onPick={setT} />
      <View>
        {READY.filter((x) => x.t === t).map((x) => {
          const was = last.get(x.id);
          const m = was && markOf(was.x);
          return <Li key={x.id} t={readyName(x)} d={m ? `${nQuestions(x.q.length)}، وآخر نتيجة ${ar(m.ok)} من ${ar(m.n)}` : nQuestions(x.q.length)} onPress={() => run(startReady(x))} />;
        })}
      </View>
      <Mut>أسئلتها ثابتة، فتقارن نتيجتك بنتيجتك السابقة. نصها من المصحف المعتمد، ولم يراجعها مختص بعد.</Mut>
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
          return <Li key={e.id} t={examName(x)} d={`${when(e.day, day)} · أصبت في ${ar(m.ok)} من ${ar(m.n)}${m.n < x.n ? ' · لم يكتمل' : ''}`} onPress={() => to('exam-result', { id: e.id })} />;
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

const s = StyleSheet.create({ trend: { flexDirection: 'row', alignItems: 'flex-end', height: 84, gap: 2 } });
