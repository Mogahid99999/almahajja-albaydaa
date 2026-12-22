/**
 * Similar ayat (TRD 7.1), a part of the exams: seen side by side, saved, written
 * on. Being asked about them is the exams' own screen. Every word comes from the
 * approved text by ayah number.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { openMushafReader } from '@/mushaf/open';
import { useQuranText } from '@/mushaf/text';

import { pairName, PAIRS, SOURCE_NOTE, sameSura, touches } from '../../data/similar';
import { keptOf } from '../../engine/plan';
import { suraOf } from '../../engine/quran';
import type { Segs } from '../../engine/segs';
import { difference, isRepeated, pairKey, type Pair } from '../../engine/similar';
import { similarResults } from '../../model/exam';
import { ar, ayahName, nSpots, pageNo, suraName } from '../../model/words';
import { act, setDoc, similarOf, useHifz } from '../../store';
import { AyahWords, Opening } from '../ayah';
import { begin, leave, to } from '../go';
import { Btn, C, Card, Chips, Empty, Field, Head, Link, Mut, P, Page, Seg, Select, Tog, useBack } from '../kit';
import { useHafsFont } from '../useMushaf';

/** Places shown at a time. */
const STEP = 30;
const NOTE = `${SOURCE_NOTE} النص من المصحف المعتمد، والمميَّز هو اختلاف حروف الكلمات بين الموضعين.`;
const useResults = () => {
  const events = useHifz((s) => s.events);
  return useMemo(() => similarResults(events), [events]);
};
export const keepSimilar = (p: Pair, x: Partial<{ sv: boolean; n: string }>) => {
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
type Filter = 'mine' | 'all' | 'same' | 'diff' | 'sv' | 'bad';
export function SimilarHome() {
  const { st, docs } = useHifz();
  const { text } = useQuranText();
  const K = useMemo<Segs>(() => keptOf(st), [st]);
  const mine = useMemo(() => PAIRS.filter((p) => touches(p, K)), [K]);
  const results = useResults();
  const repeated = useMemo(() => PAIRS.filter((p) => isRepeated(results.get(pairKey(p)))), [results]);
  const saved = (p: Pair) => similarOf(docs, pairKey(p)).sv;
  const [f, setF] = useState<Filter>(mine.length ? 'mine' : 'all');
  const [where, setWhere] = useState(0);
  const [shown, setShown] = useState(STEP);
  const everySura = useMemo(() => [...new Set(PAIRS.flatMap((p) => p.map(suraOf)))].sort((a, b) => a - b), []);
  const inSura = (p: Pair) => !where || p.some((g) => suraOf(g) === everySura[where - 1]);
  const list = (f === 'mine' ? mine : f === 'bad' ? repeated : PAIRS.filter((p) => (f === 'same' ? sameSura(p) : f === 'diff' ? !sameSura(p) : f === 'sv' ? saved(p) : true))).filter(inSura);
  const filters: [Filter, string][] = [['mine', 'في محفوظي'], ['all', 'الكل'], ['same', 'في السورة نفسها'], ['diff', 'بين سورتين'], ['sv', 'حفظتها للمراجعة'], ...(repeated.length ? [['bad', 'يتكرر خطؤك فيها'] as [Filter, string]] : [])];
  return (
    <Page bar head={<Head title="المتشابهات" onBack={leave} />}>
      <Btn big icon="edit-3" t="اختبر نفسك فيها" onPress={() => to('exam-new', { ty: 'mt' })} />
      <Chips L={filters} on={(k) => k === f} onPick={(k) => { setF(k); setShown(STEP); }} />
      <Select label="السورة" n={everySura.length + 1} v={where} text={(i) => (i ? suraName(everySura[i - 1]) : 'كل السور')} onPick={(i) => { setWhere(i); setShown(STEP); }} />
      {list.length > STEP ? <Mut align="center">{nSpots(list.length)}</Mut> : null}
      {list.slice(0, shown).map((p) => <PairRow key={pairKey(p)} p={p} text={text} />)}
      {list.length > shown ? <Link t="اعرض المزيد" onPress={() => setShown(shown + STEP)} /> : null}
      {list.length ? null : <Empty t={f === 'sv' ? 'لم تحفظ شيئًا للمراجعة بعد.' : 'لا شيء هنا.'} />}
      <Mut>{NOTE}</Mut>
    </Page>
  );
}

// ── Two places side by side ──
export function Compare({ p, text, beside, read }: { p: Pair; text: readonly string[]; beside?: boolean; read?: (g: number) => void }) {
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
    if (p && n.trim() !== was.n) keepSimilar(p, { n: n.trim() });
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
      <Tog on={was.sv} t="احفظها للمراجعة لاحقًا" onToggle={() => keepSimilar(p, { sv: !was.sv })} />
      <Mut>{NOTE}</Mut>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { backgroundColor: C.surfaceCard, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10, gap: 5 },
});
