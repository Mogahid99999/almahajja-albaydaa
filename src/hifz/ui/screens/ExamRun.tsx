/** One question after another, and what came of them. Every word of the Quran is read from the approved text. */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { openMushafReader } from '@/mushaf/open';
import { useQuranText } from '@/mushaf/text';

import { around, ayahAt, fourWords, goingOnEnd, openingEnd, reshuffle, tailStart, typeOf, wordAt, type Question } from '../../engine/exam';
import { some } from '../../engine/segs';
import { isDifference, pairKey, type Pair } from '../../engine/similar';
import { answersOf, byType, markOf, ofRow, placesOf, spentOf, timeUp, toRow, type Answered, type LiveExam } from '../../model/exam';
import { ar, ayahName, cnt, minSec, nMin, pageNo, suraName } from '../../model/words';
import { endExam, keepExam, say, similarOf, useHifz } from '../../store';
import { AyahWords } from '../ayah';
import { examName, run, startExam, tookText, TYPE_NAME } from '../exam';
import { begin, leave, swapTo } from '../go';
import { Bar, Btn, C, Card, H3, Head, Ic, Line, Link, Mut, P, Page, Tog, useBack } from '../kit';
import { NoteLine } from '../notes';
import { useLeft } from '../useLeft';
import { useHafsFont } from '../useMushaf';
import { NOTE, percent } from './Exams';
import { Compare, keepSimilar } from './Similar';
import { TopBar } from './Session';

type Text = readonly string[];
const pairOf = (q: Question): Pair => [Math.min(q.g, q.x), Math.max(q.g, q.x)];
const nWords = (n: number) => cnt(n, 'كلمة واحدة', 'كلمتان', 'كلمات', 'كلمة');

/** What is asked, in words. */
export function askOf(q: Question): string {
  switch (q.k) {
    case 'next': return 'ما الآية التي تليها؟';
    case 'cpl': return 'ما تتمة الآية؟';
    case 'mtc': return 'ما تتمة هذه الآية؟';
    case 'mts': return q.y ? 'في أي سورة جاءت هذه الآية بعد التي قبلها؟' : 'في أي سورة هذه الآية؟';
    case 'mtd': return 'المس ما اختلف في الثانية عن الأولى';
    case 'sura': return q.x === 1 ? 'في أي سورة هذه الآية؟' : 'في أي سورة هذه الآيات؟';
    case 'vow': return 'ما الضبط الصحيح للكلمة الناقصة؟';
    case 'ord': return `ما السورة التي ${q.x > 0 ? 'تلي' : 'تسبق'} سورة ${suraName(q.g)}؟`;
  }
}
/** A choice, as it stands in the text. */
function Choice({ q, n, text, size = 21 }: { q: Question; n: number; text: Text; size?: number }) {
  if (q.k === 'sura' || q.k === 'mts' || q.k === 'ord') return <Txt weight="display" size={18} color={C.primaryTeal} style={{ lineHeight: 32 }}>{suraName(n)}</Txt>;
  if (q.k === 'next') return <AyahWords quiet text={text} g={n} to={openingEnd(text, n)} tail={openingEnd(text, n) < text[n].split(' ').length - 1} size={size} />;
  const g = ayahAt(n);
  const to = q.k === 'vow' ? wordAt(n) : q.k === 'cpl' ? goingOnEnd(text, n) : fourWords(text, n);
  return <AyahWords quiet text={text} g={g} from={wordAt(n)} to={to} tail={q.k !== 'vow' && to < text[g].split(' ').length - 1} size={q.k === 'vow' ? size + 5 : size} />;
}
const saidChoice = (q: Question, n: number, text: Text): string => {
  if (q.k === 'sura' || q.k === 'mts' || q.k === 'ord') return `سورة ${suraName(n)}`;
  const W = text[q.k === 'next' ? n : ayahAt(n)].split(' ');
  return q.k === 'next' ? W.slice(0, openingEnd(text, n) + 1).join(' ') : W.slice(wordAt(n), (q.k === 'vow' ? wordAt(n) : q.k === 'cpl' ? goingOnEnd(text, n) : fourWords(text, n)) + 1).join(' ');
};
/** What the question is about. `open`: answered, so the place may be named and the word filled in. */
function Shown({ q, text, open }: { q: Question; text: Text; open?: boolean }) {
  if (q.k === 'ord' || q.k === 'mtd') return null;
  // The ayah is named where its words alone are not enough to tell it.
  const named = open || q.k === 'mtc' || q.k === 'vow';
  const faint = (g: number) => <View key={g} style={{ opacity: 0.6 }}><AyahWords text={text} g={g} size={20} /></View>;
  const body = () => {
    if (q.k === 'next') {
      const from = q.x ? 0 : tailStart(text, q.g);
      return <>{Array.from({ length: q.x }, (_, i) => <AyahWords key={i} text={text} g={q.g - q.x + i} size={22} />)}<AyahWords text={text} g={q.g} from={from} lead={from > 0} size={22} /></>;
    }
    if (q.k === 'cpl') return <AyahWords text={text} g={q.g} from={q.x} to={q.y - 1} lead={q.x > 0} tail size={22} />;
    if (q.k === 'mtc') return <AyahWords text={text} g={q.g} to={q.y - 1} tail size={22} />;
    if (q.k === 'mts') return <>{q.y ? faint(q.g - 1) : null}<AyahWords text={text} g={q.g} size={22} /></>;
    if (q.k === 'sura') return <>{Array.from({ length: q.x }, (_, i) => <AyahWords key={i} text={text} g={q.g + i} size={22} />)}</>;
    const [a, b] = around(text, q.g, q.x);
    return <AyahWords text={text} g={q.g} from={a} to={b} lead={a > 0} tail={b < text[q.g].split(' ').length - 1} gap={open ? undefined : q.x} look={open ? (w) => (w === q.x ? 'mark' : undefined) : undefined} size={22} />;
  };
  return <Card><Mut>{`${named ? ayahName(q.g) : 'من القرآن الكريم'}${open ? ` · ص ${ar(pageNo(q.g))}` : ''}`}</Mut>{body()}</Card>;
}

/** Beside the title, quiet until the last minute. */
function Clock({ x }: { x: LiveExam }) {
  const left = useLeft(x) ?? 0;
  const near = left <= 60;
  return (
    <View accessible accessibilityRole="timer" accessibilityLabel={`بقي من الوقت ${nMin(Math.round(left / 60))}`} style={[s.clock, near && { backgroundColor: C.hint }]}>
      <Txt size={15} weight="semibold" align="center" color={near ? C.hintInk : C.primaryTeal} numberOfLines={1} maxFontSizeMultiplier={1.2}>{minSec(left)}</Txt>
    </View>
  );
}

export function ExamRun() {
  const x = useHifz((h) => h.exam);
  const { text } = useQuranText();
  const font = useHafsFont();
  /** The question on the screen: the first not answered, then on by «التالي». */
  const [i, setI] = useState(() => Math.min(x?.done.length ?? 0, (x?.L.length ?? 1) - 1));
  const id = useRef(x?.id);
  /** Since when the exam has been on the screen: without a limit only that time counts. */
  const from = useRef(Date.now());
  const spent = (y: LiveExam): number => {
    const now = Date.now();
    const on = Math.min(600, Math.max(0, (now - from.current) / 1000));
    from.current = now;
    return y.lim ? spentOf(y, now) : y.dur + on;
  };
  const ending = useRef(false);
  const all = !!x && x.done.length >= x.L.length;
  const end = () => {
    if (ending.current) return;
    ending.current = true;
    run(endExam().then((id) => (id ? swapTo('exam-result', { id }) : leave())).finally(() => (ending.current = false)));
  };
  const back = () => {
    if (all) return end();
    leave();
    if (x?.lim) say('حُفظ مكانك، والوقت يمضي. أكمله من «اختبارات»');
    else if (x?.done.length) say('حُفظ مكانك. أكمله من «اختبارات» متى شئت');
  };
  useBack(back);
  useEffect(() => {
    if (!x && !ending.current) leave();
    const keep = () => {
      const y = useHifz.getState().exam;
      if (y && y.id === id.current && y.done.length < y.L.length) keepExam({ ...y, dur: spent(y) });
    };
    const sub = AppState.addEventListener('change', (a) => (a === 'active' ? void (from.current = Date.now()) : keep()));
    return () => {
      sub.remove();
      keep();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The time ran out (store.ts wrote it): what came of it.
  useEffect(() => {
    if (x || ending.current || !id.current) return;
    if (useHifz.getState().events.some((e) => e.id === id.current)) swapTo('exam-result', { id: id.current });
  }, [x]);
  if (!x || !text || !font) return <View style={{ flex: 1, backgroundColor: C.bgSand }} />;
  const q = x.L[i];
  const given = x.done[i] ? ofRow(x.done[i]) : null;
  const answer = (picked: number, words?: number[]) => {
    if (given) return;
    if (timeUp(x, Date.now())) return end();
    keepExam({ ...x, done: [...x.done, toRow(q, picked, words)], dur: spent(x) });
  };
  const next = () => {
    if (i + 1 < x.L.length) setI(i + 1);
    else end();
  };
  return <Ask key={`${x.id}${i}`} q={q} text={text} title={`السؤال ${ar(i + 1)} من ${ar(x.L.length)}`} sub={TYPE_NAME[typeOf(q.k)]} f={x.done.length / x.L.length} given={given} last={i === x.L.length - 1} end={x.lim ? <Clock x={x} /> : undefined} onClose={back} onAnswer={answer} onNext={next} />;
}

function Ask({ q, text, title, sub, f, given, last, end, onClose, onAnswer, onNext }: {
  q: Question; text: Text; title: string; sub: string; f: number; given: Answered | null; last: boolean; end?: ReactNode; onClose: () => void; onAnswer: (picked: number, words?: number[]) => void; onNext: () => void;
}) {
  const router = useRouter();
  const [sel, setSel] = useState<number[]>([]);
  const touch = q.k === 'mtd';
  const check = () => onAnswer(isDifference(text, { ty: 'dif', pair: [q.x, q.g], k: 1, n: q.y }, sel) ? 1 : 0, sel);
  return (
    <Page
      head={<View style={{ backgroundColor: C.paper }}><TopBar title={title} sub={sub} onClose={onClose} closeLabel="الخروج من الاختبار" end={end} /><View style={{ paddingHorizontal: 14, paddingBottom: 8 }}><Bar f={f} /></View></View>}
      foot={given ? <Btn big t={last ? 'النتيجة' : 'التالي'} onPress={onNext} /> : touch ? <><Btn big off={!sel.length} t="تحقّق" onPress={check} /><Link t="لا أعرف" onPress={() => onAnswer(-1)} /></> : <Link t="لا أعرف" onPress={() => onAnswer(-1)} />}
    >
      {given ? <Verdict x={given} /> : <H3 style={{ textAlign: 'center' }}>{askOf(q)}</H3>}
      {touch && !given ? (
        <>
          <Card><Mut>{`الأولى: ${ayahName(q.x)}`}</Mut><AyahWords text={text} g={q.x} size={22} /></Card>
          <Card><Mut>{`الثانية: ${ayahName(q.g)}`}</Mut><AyahWords text={text} g={q.g} size={22} look={(w) => (sel.includes(w) ? 'picked' : undefined)} onWord={(w) => setSel(sel.includes(w) ? sel.filter((y) => y !== w) : [...sel, w])} /></Card>
          <Mut align="center">{nWords(q.y)}</Mut>
        </>
      ) : null}
      <Shown q={q} text={text} open={!!given} />
      {q.k === 'vow' && !given ? <Mut align="center">الضبط برواية حفص عن عاصم. هذه كلمات من القرآن حروفها واحدة.</Mut> : null}
      {q.o.length ? (
        <View style={{ gap: 8 }}>
          {q.o.map((n, i) => {
            const right = !!given && i === q.a;
            const wrong = !!given && !right && given.picked === i;
            return (
              <Pressable key={i} disabled={!!given} onPress={() => onAnswer(i)} accessibilityRole="button" accessibilityLabel={saidChoice(q, n, text) + (right ? '، الصواب' : wrong ? '، اختيارك' : '')} style={({ pressed }) => [s.choice, right && { backgroundColor: C.okBg, borderColor: C.okInk }, wrong && { backgroundColor: '#f3d9d0', borderColor: C.bad }, pressed && { opacity: 0.75 }]}>
                <View style={{ flex: 1 }}><Choice q={q} n={n} text={text} /></View>
                {right ? <Ic name="check" color={C.okInk} /> : wrong ? <Ic name="x" color={C.bad} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {given && typeOf(q.k) === 'mt' ? <Beside q={q} text={text} offer={!given.ok} /> : null}
      {given && q.k !== 'ord' ? <Link t="افتحها في المصحف" onPress={() => openMushafReader(router, pageNo(q.g))} /> : null}
    </Page>
  );
}
function Verdict({ x: { q, ok, picked } }: { x: Answered }) {
  const right = q.o[q.a];
  const t = ok ? 'صواب'
    : q.k === 'mtd' ? (picked < 0 ? 'هذا هو الفرق' : 'ليس هذا كل الفرق. انظر المميَّز')
    : q.k === 'sura' || q.k === 'mts' ? `هي في سورة ${suraName(right)}`
    : q.k === 'ord' ? `هي سورة ${suraName(right)}`
    : q.k === 'mtc' && picked >= 0 && ayahAt(q.o[picked]) === q.x ? 'هذه تتمة الآية الأخرى'
    : 'انظر الصواب';
  return (
    <View style={[s.verdict, { backgroundColor: ok ? C.okBg : C.hint }]} accessibilityRole="alert">
      <Ic name={ok ? 'check' : 'info'} color={ok ? C.okInk : C.hintInk} /><Txt size={16} weight="semibold" color={ok ? C.okInk : C.hintInk} style={{ flex: 1 }}>{t}</Txt>
    </View>
  );
}
/** The two similar ayat, the student's own note on them, and keeping them. */
function Beside({ q, text, offer }: { q: Question; text: Text; offer: boolean }) {
  const docs = useHifz((h) => h.docs);
  const p = pairOf(q);
  const mine = similarOf(docs, pairKey(p));
  return (
    <>
      <H3>قارن بينهما</H3>
      <Compare p={p} text={text} />
      {mine.n ? <NoteLine note={{ t: '', n: mine.n, d: 0 }} /> : null}
      {offer || mine.sv ? <Tog on={mine.sv} t="احفظها للمراجعة لاحقًا" onToggle={() => keepSimilar(p, { sv: !mine.sv })} /> : null}
    </>
  );
}

// ── «نتيجتك» ──
export function ExamResult() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const e = useHifz((h) => h.events.find((x) => x.id === id));
  const { text } = useQuranText();
  const font = useHafsFont();
  const [shown, setShown] = useState(10);
  useBack(leave);
  useEffect(() => {
    if (!e?.exam) leave();
  }, [e]);
  if (!e?.exam || !text || !font) return <Page head={<Head title="نتيجتك" onBack={leave} />}>{null}</Page>;
  const L = answersOf(e.exam);
  const m = markOf(e.exam);
  const wrong = L.filter((x) => !x.ok);
  const places = placesOf(wrong.map((x) => x.q));
  return (
    <Page
      head={<Head title="نتيجتك" sub={examName(e.exam)} onBack={leave} />}
      foot={wrong.length ? <><Btn big t="أعد ما أخطأت فيه" onPress={() => run(startExam('redo', wrong.map((x) => reshuffle(x.q)), { replace: true }))} /><Link t="يكفي الآن" onPress={leave} /></> : <Btn big t="تم" onPress={leave} />}
    >
      <View style={{ alignItems: 'center', gap: 4, paddingVertical: 8 }}>
        <Ic name={wrong.length || m.none ? 'book-open' : 'check-circle'} size={38} color={wrong.length || m.none ? C.primaryTeal : C.okInk} />
        <Txt weight="display" size={21} align="center" color={C.primaryTeal} style={{ alignSelf: 'stretch', lineHeight: 36 }}>{`أصبت في ${ar(m.ok)} من ${ar(m.n)}`}</Txt>
        <Mut align="center">{[percent(m.n ? m.ok / m.n : 0), `الصواب ${ar(m.ok)}`, `الخطأ ${ar(m.bad)}`, m.idk ? `لا أعرف ${ar(m.idk)}` : '', m.none ? `دون جواب ${ar(m.none)}` : ''].filter(Boolean).join('، ')}</Mut>
        <Mut align="center">{`المدة: ${tookText(e)}`}</Mut>
      </View>
      {L.length ? <Card style={{ gap: 0 }}>{byType(L).map((x) => <Line key={x.t} t={TYPE_NAME[x.t]} v={`${ar(x.ok)} من ${ar(x.n)}`} />)}</Card> : null}
      {wrong.length ? <H3>راجع ما أخطأت فيه</H3> : m.none ? null : <P align="center">أحسنت، تقبّل الله منك.</P>}
      {some(places) ? <Btn soft icon="rotate-ccw" t="راجع مواضعها في المصحف" onPress={() => begin('review', places)} /> : null}
      {wrong.slice(0, shown).map((x, n) => <Missed key={n} x={x} text={text} />)}
      {wrong.length > shown ? <Link t="اعرض المزيد" onPress={() => setShown(shown + 10)} /> : null}
      <Mut>{NOTE}</Mut>
    </Page>
  );
}
function Missed({ x, text }: { x: Answered; text: Text }) {
  const router = useRouter();
  const { q, picked } = x;
  return (
    <View style={{ gap: 8, paddingBottom: 10 }}>
      <Mut>{`${TYPE_NAME[typeOf(q.k)]}: ${askOf(q)}`}</Mut>
      {q.k === 'mtd' ? <Compare p={pairOf(q)} text={text} /> : <Shown q={q} text={text} open />}
      {q.o.length ? (
        <Card>
          <Mut>{picked < 0 ? 'قلت: لا أعرف' : 'اخترت'}</Mut>
          {picked < 0 ? null : <Choice q={q} n={q.o[picked]} text={text} size={19} />}
          <Txt size={13} weight="semibold" color={C.okInk}>الصواب</Txt>
          <Choice q={q} n={q.o[q.a]} text={text} size={19} />
        </Card>
      ) : null}
      {q.k === 'ord' ? null : <Link align="right" t="افتحها في المصحف" onPress={() => openMushafReader(router, pageNo(q.g))} />}
    </View>
  );
}

const s = StyleSheet.create({
  clock: { minWidth: 56, height: 36, borderRadius: 18, paddingHorizontal: 8, justifyContent: 'center' },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 14, padding: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, borderRadius: 16, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 14, paddingVertical: 8 },
});
