/**
 * Similar ayat (TRD 7.1): seen side by side, then asked about. Every word comes
 * from the approved text by ayah number. Nothing here touches what is memorized,
 * the portion or any comparison: an answer is an event of its own.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { openMushafReader } from '@/mushaf/open';
import { useQuranText } from '@/mushaf/text';

import { asks as canAsk, pairName, PAIRS, REVIEW_NOTE, sameSura, touches } from '../../data/similar';
import { newId, type QuizAnswer } from '../../engine/events';
import { keptOf } from '../../engine/plan';
import { juzOf, suraOf } from '../../engine/quran';
import type { Segs } from '../../engine/segs';
import { buildQuiz, difference, isDifference, isRepeated, pairKey, quizResults, type Pair, type Question } from '../../engine/similar';
import { ar, ayahName, cnt, nQuestions, nSpots, pageNo, suraName } from '../../model/words';
import { act, say, setDoc, similarOf, useHifz } from '../../store';
import { AyahWords, Opening } from '../ayah';
import { begin, leave, to } from '../go';
import { Btn, C, Card, Chips, Empty, Field, H3, Head, Ic, Link, Mut, P, Page, Seg, Select, Tog, useBack } from '../kit';
import { NoteLine } from '../notes';
import { useHafsFont } from '../useMushaf';
import { TopBar } from './Session';

const MAX = 10;
/** Places shown at a time. */
const STEP = 30;
const NOTE = `${REVIEW_NOTE} النص من المصحف المعتمد، والمميَّز هو اختلاف حروف الكلمات بين الموضعين.`;
const nWords = (n: number) => cnt(n, 'كلمة واحدة', 'كلمتان', 'كلمات', 'كلمة');
const useResults = () => {
  const events = useHifz((s) => s.events);
  return useMemo(() => quizResults(events), [events]);
};
const keep = (p: Pair, x: Partial<{ sv: boolean; n: string }>) => {
  const k = pairKey(p);
  void act(setDoc('similar', k, { ...similarOf(useHifz.getState().docs, k), ...x })).catch(() => {});
};

function PairRow({ p, text, onPress }: { p: Pair; text: readonly string[] | null; onPress?: () => void }) {
  const docs = useHifz((s) => s.docs);
  const results = useResults();
  const k = pairKey(p);
  const marks = [similarOf(docs, k).sv && 'محفوظة للمراجعة', isRepeated(results.get(k)) && 'يتكرر خطؤك فيها'].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress ?? (() => to('pair', { k }))} accessibilityRole="button" accessibilityLabel={[pairName(p), marks].filter(Boolean).join('، ')} style={({ pressed }) => [s.row, pressed && { opacity: 0.75 }]}>
      <Txt size={13} weight="semibold" color={C.accentBrassMuted}>{[pairName(p), marks].filter(Boolean).join(' · ')}</Txt>
      <Opening text={text} g={p[0]} />
    </Pressable>
  );
}

// ── Browsing, and choosing what to be asked about ──
type Filter = 'mine' | 'all' | 'same' | 'diff' | 'sv';
type Scope = 'mine' | 'sura' | 'juz' | 'sv' | 'all';
export function SimilarHome() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { st, docs } = useHifz();
  const { text } = useQuranText();
  const [test, setTest] = useState(tab === 'test');
  const K = useMemo<Segs>(() => keptOf(st), [st]);
  const mine = useMemo(() => PAIRS.filter((p) => touches(p, K)), [K]);
  const saved = (p: Pair) => similarOf(docs, pairKey(p)).sv;
  const [f, setF] = useState<Filter>(mine.length ? 'mine' : 'all');
  const [where, setWhere] = useState(0);
  const [shown, setShown] = useState(STEP);
  const everySura = useMemo(() => [...new Set(PAIRS.flatMap((p) => p.map(suraOf)))].sort((a, b) => a - b), []);
  const inSura = (p: Pair) => !where || p.some((g) => suraOf(g) === everySura[where - 1]);
  const list = (f === 'mine' ? mine : PAIRS.filter((p) => (f === 'same' ? sameSura(p) : f === 'diff' ? !sameSura(p) : f === 'sv' ? saved(p) : true))).filter(inSura);

  const results = useResults();
  const asks = useMemo(() => PAIRS.filter(canAsk), []);
  const suras = useMemo(() => [...new Set(asks.flatMap((p) => p.map(suraOf)))].sort((a, b) => a - b), [asks]);
  const juz = useMemo(() => [...new Set(asks.flatMap((p) => p.map(juzOf)))].sort((a, b) => a - b), [asks]);
  const [want, setSc] = useState<Scope | null>(null);
  const sc: Scope = want ?? (asks.some((p) => touches(p, K)) ? 'mine' : 'all');
  const [sura, setSura] = useState(0);
  const [j, setJ] = useState<number | null>(null);
  const si = Math.min(sura, Math.max(0, suras.length - 1));
  const ji = Math.min(j ?? juz.length - 1, Math.max(0, juz.length - 1));
  const pool = asks.filter((p) => (sc === 'mine' ? touches(p, K) : sc === 'sura' ? p.some((g) => suraOf(g) === suras[si]) : sc === 'juz' ? p.some((g) => juzOf(g) === juz[ji]) : sc === 'sv' ? saved(p) : true));
  const repeated = asks.filter((p) => isRepeated(results.get(pairKey(p))));
  const start = () => {
    if (text) openQuiz(buildQuiz(text, pool, results, MAX));
  };
  const seg = <Seg L={[[0, 'تصفّحها'], [1, 'اختبر نفسك']]} v={test ? 1 : 0} onPick={(v) => setTest(v === 1)} />;
  if (!test)
    return (
      <Page key="see" bar head={<Head title="المتشابهات" onBack={leave} />}>
        {seg}
        <Chips L={[['mine', 'في محفوظي'], ['all', 'الكل'], ['same', 'في السورة نفسها'], ['diff', 'بين سورتين'], ['sv', 'حفظتها للمراجعة']]} on={(k) => k === f} onPick={(k) => { setF(k); setShown(STEP); }} />
        <Select label="السورة" n={everySura.length + 1} v={where} text={(i) => (i ? suraName(everySura[i - 1]) : 'كل السور')} onPick={(i) => { setWhere(i); setShown(STEP); }} />
        {list.length > STEP ? <Mut align="center">{nSpots(list.length)}</Mut> : null}
        {list.slice(0, shown).map((p) => <PairRow key={pairKey(p)} p={p} text={text} />)}
        {list.length > shown ? <Link t="اعرض المزيد" onPress={() => setShown(shown + STEP)} /> : null}
        {list.length ? null : <Empty t={f === 'sv' ? 'لم تحفظ شيئًا للمراجعة بعد.' : 'لا شيء هنا.'} />}
        <Mut>{NOTE}</Mut>
      </Page>
    );
  return (
    <Page key="ask" bar head={<Head title="المتشابهات" onBack={leave} />} foot={<Btn big off={!pool.length} t="ابدأ الاختبار" onPress={start} />}>
      {seg}
      <H3>من أين تختبر نفسك؟</H3>
      <Chips L={[['mine', 'ما أحفظه'], ['sura', 'سورة'], ['juz', 'جزء'], ['sv', 'ما حفظته للمراجعة'], ['all', 'كل المتشابهات']]} on={(k) => k === sc} onPick={setSc} />
      {sc === 'sura' && suras.length ? <Select label="السورة" n={suras.length} v={si} text={(i) => suraName(suras[i])} onPick={setSura} /> : null}
      {sc === 'juz' && juz.length ? <Select label="الجزء" n={juz.length} v={ji} text={(i) => `الجزء ${ar(juz[i] + 1)}`} onPick={setJ} /> : null}
      {pool.length ? <Mut align="center">{`${nSpots(pool.length)} في هذا النطاق. حتى ${nQuestions(MAX)} في المرة، ويعمل دون إنترنت.`}</Mut> : <Empty t={sc === 'sv' ? 'لم تحفظ شيئًا للمراجعة بعد. افتح موضعًا وفعّل «احفظها للمراجعة لاحقًا».' : 'لا متشابهات هنا.'} />}
      {repeated.length ? (
        <>
          <H3>يتكرر خطؤك فيها</H3>
          <Mut>نبدأ بها في كل اختبار، حتى تجيب عنها صوابًا مرتين متتاليتين.</Mut>
          {repeated.slice(0, 5).map((p) => <PairRow key={pairKey(p)} p={p} text={text} />)}
        </>
      ) : null}
      <Mut>{`${REVIEW_NOTE} نص الأسئلة والخيارات كلها من المصحف المعتمد.`}</Mut>
    </Page>
  );
}

// ── Two places side by side ──
function Compare({ p, text, beside, read }: { p: Pair; text: readonly string[]; beside?: boolean; read?: (g: number) => void }) {
  const D = useMemo(() => difference(text, p), [text, p]);
  return (
    <View style={{ flexDirection: beside ? 'row' : 'column', gap: 8 }}>
      {p.map((g, k) => (
        <Card key={g} style={beside ? { flex: 1, paddingHorizontal: 9 } : undefined}>
          <Mut>{`${ayahName(g)} · ص ${ar(pageNo(g))}`}</Mut>
          <AyahWords text={text} g={g} look={(w) => (D[k].has(w) ? 'mark' : undefined)} />
          {read ? <Link t="افتحها في المصحف" onPress={() => read(g)} /> : null}
        </Card>
      ))}
    </View>
  );
}
export function PairView() {
  const { k } = useLocalSearchParams<{ k: string }>();
  const router = useRouter();
  const docs = useHifz((h) => h.docs);
  const { text } = useQuranText();
  const font = useHafsFont();
  const p = PAIRS.find((x) => pairKey(x) === k);
  const was = similarOf(docs, k);
  const [n, setN] = useState(was.n);
  const [col, setCol] = useState<boolean | null>(null);
  const save = () => {
    if (p && n.trim() !== was.n) keep(p, { n: n.trim() });
  };
  const back = () => {
    save();
    leave();
  };
  useBack(back);
  useEffect(() => {
    if (!p) leave();
  }, [p]);
  if (!p || !text || !font) return <Page head={<Head title="المتشابهات" onBack={back} />}>{null}</Page>;
  const D = difference(text, p);
  const short = Math.max(...p.map((g) => text[g].split(' ').length)) <= 12;
  const beside = col ?? short;
  return (
    <Page head={<Head title={sameSura(p) ? `موضعان في سورة ${suraName(suraOf(p[0]))}` : 'موضعان في سورتين'} onBack={back} />} foot={<Btn big t="راجع الموضعين" onPress={() => { save(); begin('review', [[p[0], p[0]], [p[1], p[1]]]); }} />}>
      <Seg L={[[1, 'متجاورتان'], [0, 'متتاليتان']]} v={beside ? 1 : 0} onPick={(v) => setCol(v === 1)} />
      <Compare p={p} text={text} beside={beside} read={(g) => openMushafReader(router, pageNo(g))} />
      {D[0].size || D[1].size ? null : <Empty t="كلمات الموضعين واحدة. الفرق في السياق قبلهما وبعدهما." />}
      <Field label="ملاحظتك: كيف تفرّق بينهما؟" placeholder="اكتبها بعبارتك" v={n} onChange={setN} onBlur={save} lines={2} />
      <Tog on={was.sv} t="احفظها للمراجعة لاحقًا" onToggle={() => keep(p, { sv: !was.sv })} />
      <Mut>{NOTE}</Mut>
    </Page>
  );
}

// ── The quiz ──
let next: Question[] | null = null;
function openQuiz(L: Question[]) {
  if (!L.length) return;
  next = L;
  to('mtquiz');
}
type Given = { picked: number[]; ok: boolean };

/** Opened with questions made already, or with `a`,`b`: the passage just finished. */
export function SimilarQuiz() {
  const { a, b } = useLocalSearchParams<{ a?: string; b?: string }>();
  const { text } = useQuranText();
  const font = useHafsFont();
  const results = useResults();
  const [L, setL] = useState<Question[] | null>(() => {
    const x = next;
    next = null;
    return x;
  });
  const [given, setGiven] = useState<Given[]>([]);
  const [id, setId] = useState(newId);
  const [t0, setT0] = useState(Date.now);
  const [i, setI] = useState(0);
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (L || !text) return;
    const made = a ? buildQuiz(text, PAIRS.filter((p) => touches(p, [[Number(a), Number(b)]])), results, MAX) : [];
    if (made.length) setL(made);
    else leave();
  }, [L, text, a, b, results]);
  const back = () => {
    leave();
    if (L && given.length && i < L.length) say('حُفظت إجاباتك');
  };
  useBack(back);
  if (!L || !text || !font) return <View style={{ flex: 1, backgroundColor: C.bgSand }} />;

  /** Written with every answer, so leaving half-way loses none. */
  const answer = (g: Given) => {
    const all = [...given, g];
    setGiven(all);
    const quiz = all.map((x, n): QuizAnswer => ({ a: L[n].pair[0], b: L[n].pair[1], ty: L[n].ty, ok: x.ok }));
    void act({ events: [{ id, day: useHifz.getState().day, kind: 'quiz', quiz, dur: Math.max(1, Math.round((Date.now() - t0) / 1000)), edited_at: 0 }] }).catch(() => {});
  };
  if (i >= L.length) {
    const wrong = L.filter((_, n) => !given[n]?.ok);
    const pairs = wrong.map((q) => q.pair).filter((p, n, all) => all.findIndex((x) => pairKey(x) === pairKey(p)) === n);
    const redo = () => {
      setL(wrong);
      setGiven([]);
      setId(newId());
      setT0(Date.now());
      setI(0);
      setAgain(true);
    };
    return (
      <Page key="end" head={<Head title="نتيجتك" onBack={back} />} foot={wrong.length ? <><Btn big t="أعد ما أخطأت فيه" onPress={redo} /><Link t="يكفي الآن" onPress={back} /></> : <Btn big t="تم" onPress={back} />}>
        <View style={{ alignItems: 'center', gap: 4, paddingVertical: 8 }}>
          <Ic name={wrong.length ? 'book-open' : 'check-circle'} size={38} color={wrong.length ? C.primaryTeal : C.okInk} />
          <Txt weight="display" size={21} align="center" color={C.primaryTeal} style={{ alignSelf: 'stretch', lineHeight: 36 }}>{`أصبت في ${ar(L.length - wrong.length)} من ${ar(L.length)}`}</Txt>
          <Mut align="center">لا يغيّر هذا محفوظك ولا تقدير قوته.</Mut>
        </View>
        {pairs.length ? <><H3>راجع هذه</H3>{pairs.map((p) => <PairRow key={pairKey(p)} p={p} text={text} />)}</> : <P align="center">أحسنت، تقبّل الله منك.</P>}
      </Page>
    );
  }
  return <Ask key={`${id}${i}`} q={L[i]} text={text} title={`السؤال ${ar(i + 1)} من ${ar(L.length)}`} sub={again ? 'إعادة ما أخطأت فيه' : 'المتشابهات'} given={given[i]} last={i === L.length - 1} onClose={back} onAnswer={answer} onNext={() => setI(i + 1)} />;
}

const ASK = { dif: () => 'المس ما اختلف في الثانية عن الأولى', cpl: () => 'ما تتمة هذه الآية؟', sur: (same: boolean) => (same ? 'في أي سورة جاءت هذه الآية بعد التي قبلها؟' : 'في أي سورة هذه الآية؟') };
function Ask({ q, text, title, sub, given, last, onClose, onAnswer, onNext }: {
  q: Question; text: readonly string[]; title: string; sub: string; given?: Given; last: boolean; onClose: () => void; onAnswer: (g: Given) => void; onNext: () => void;
}) {
  const docs = useHifz((h) => h.docs);
  const [sel, setSel] = useState<number[]>([]);
  const g = q.pair[q.k];
  const other = q.pair[1 - q.k];
  const mine = similarOf(docs, pairKey(q.pair));
  const pick = (n: number) => given || onAnswer({ picked: [n], ok: q.ty !== 'dif' && n === q.answer });
  const verdict = given?.ok ? 'صواب' : q.ty === 'dif' ? 'ليس هذا كل الفرق. انظر المميَّز' : q.ty === 'sur' ? `هي في سورة ${suraName(suraOf(g))}` : 'هذه تتمة الآية الأخرى';
  return (
    <Page
      head={<View style={{ backgroundColor: C.paper }}><TopBar title={title} sub={sub} onClose={onClose} closeLabel="الخروج من الاختبار" /></View>}
      foot={given ? <Btn big t={last ? 'النتيجة' : 'التالي'} onPress={onNext} /> : q.ty === 'dif' ? <Btn big off={!sel.length} t="تحقّق" onPress={() => onAnswer({ picked: sel, ok: isDifference(text, q, sel) })} /> : null}
    >
      {given ? (
        <View style={[s.verdict, { backgroundColor: given.ok ? C.okBg : C.hint }]} accessibilityRole="alert">
          <Ic name={given.ok ? 'check' : 'info'} color={given.ok ? C.okInk : C.hintInk} /><Txt size={16} weight="semibold" color={given.ok ? C.okInk : C.hintInk} style={{ flex: 1 }}>{verdict}</Txt>
        </View>
      ) : <H3 style={{ textAlign: 'center' }}>{ASK[q.ty](q.ty === 'sur' && q.same)}</H3>}
      {q.ty === 'dif' ? (given ? null : (
        <>
          <Card><Mut>{`الأولى: ${ayahName(other)}`}</Mut><AyahWords text={text} g={other} size={22} /></Card>
          <Card><Mut>{`الثانية: ${ayahName(g)}`}</Mut><AyahWords text={text} g={g} size={22} look={(w) => (sel.includes(w) ? 'picked' : undefined)} onWord={(w) => setSel(sel.includes(w) ? sel.filter((x) => x !== w) : [...sel, w])} /></Card>
          <Mut align="center">{nWords(q.n)}</Mut>
        </>
      )) : (
        <>
          <Card>
            <Mut>{q.ty === 'cpl' ? ayahName(g) : 'من القرآن الكريم'}</Mut>
            {q.ty === 'sur' && q.same ? <View style={{ opacity: 0.6 }}><AyahWords text={text} g={g - 1} size={20} /></View> : null}
            <AyahWords text={text} g={g} size={22} to={q.ty === 'cpl' ? q.i - 1 : undefined} tail={q.ty === 'cpl'} />
          </Card>
          <View style={{ gap: 8 }}>
            {q.choices.map((c, n) => {
              const right = !!given && n === q.answer;
              const wrong = !!given && !right && given.picked[0] === n;
              return (
                <Pressable key={n} disabled={!!given} onPress={() => pick(n)} accessibilityRole="button" accessibilityLabel={(typeof c === 'number' ? `سورة ${suraName(c)}` : c) + (right ? '، الصواب' : wrong ? '، اختيارك' : '')} style={({ pressed }) => [s.choice, right && { backgroundColor: C.okBg, borderColor: C.okInk }, wrong && { backgroundColor: '#f3d9d0', borderColor: C.bad }, pressed && { opacity: 0.75 }]}>
                  <View style={{ flex: 1 }}>
                    {q.ty === 'cpl' ? <AyahWords quiet text={text} g={n === q.answer ? g : other} from={q.i} to={q.i + String(c).split(' ').length - 1} size={21} /> : <Txt weight="display" size={18} color={C.primaryTeal} style={{ lineHeight: 32 }}>{suraName(c as number)}</Txt>}
                  </View>
                  {right ? <Ic name="check" color={C.okInk} /> : wrong ? <Ic name="x" color={C.bad} /> : null}
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      {given ? (
        <>
          <H3>قارن بينهما</H3>
          <Compare p={q.pair} text={text} />
          {mine.n ? <NoteLine note={{ t: '', n: mine.n, d: 0 }} /> : null}
          {given.ok ? null : <Tog on={mine.sv} t="احفظها للمراجعة لاحقًا" onToggle={() => keep(q.pair, { sv: !mine.sv })} />}
        </>
      ) : null}
    </Page>
  );
}

const s = StyleSheet.create({
  row: { backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, gap: 5 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 14, padding: 12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, borderRadius: 16, borderWidth: 1.5, borderColor: C.borderSand2, backgroundColor: C.field, paddingHorizontal: 14, paddingVertical: 8 },
});
