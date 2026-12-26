/**
 * After a session (prototype: f.js done). It is recorded already; everything
 * here is optional, and every choice writes the same record again from the state
 * before the session.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import type { AyahMark, SessionWords } from '@/components/mushaf/MushafPage';
import { Txt } from '@/components/ui';
import { hifzAyat, notesLine, summarize } from '@/tasmee/results';

import { asks, PAIRS, touches } from '../../data/similar';
import type { SelfRating } from '../../engine/events';
import { cyclePool, farPool, isLive, keptOf, nearPool } from '../../engine/plan';
import { both, size, some, type Seg } from '../../engine/segs';
import { hasWard } from '../../model/wird';
import { asksWhere, covered, endOf, gained, mostlyKept, newMark, outcomeChange, undoChange, type Mark, type Outcome } from '../../model/session';
import { ar, nAyatObj, nOf, nSpots, nTimesObj, pageNo, pageSeg, passage, passages } from '../../model/words';
import { ResultsSheet } from '../listen/ResultsSheet';
import { act, endSession, say, spotsOf, stumbled, useHifz } from '../../store';
import { savedOf } from '../../recording';
import { RecBox } from '../../recording/ui';
import { WordMask } from '../../wordMask';
import { Ayat } from '../ayah';
import { examSimilar, run } from '../exam';
import { itemMark, leave, markOf, to } from '../go';
import { Btn, C, Card, Chips, Field, Fold, H3, Head, Ic, Li, Link, Mut, P, Page, Seg as Choice, useBack, useFolds } from '../kit';
import { noteText, NoteSheet, toggleStumble } from '../notes';
import { Pager, type Recorded } from './Session';

export const RATINGS = [[3, 'بسهولة'], [2, 'مع تعثر'], [1, 'احتجت النص']] as const;
const LATER = [[1, 'غدًا'], [3, 'بعد ٣ أيام'], [7, 'بعد أسبوع']] as const;

export function Done({ rec, setRec, text, onNext, onBack }: { rec: Recorded; setRec: (r: Recorded) => void; text: readonly string[] | null; onNext: (m: Mark) => void; onBack: () => void }) {
  const h = useHifz();
  const { o, before, wird, m } = rec;
  const { st, plan } = h;
  const a = o.a;
  const b = endOf(o);
  const folds = useFolds();
  const [note, setNote] = useState('');
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [p, setP] = useState(pageNo(a));
  const change = useMemo(() => outcomeChange(before, o, h.day, wird), [before, o, h.day, wird]);

  // Recorded as the screen opens; each choice after that replaces the record.
  const write = (x: Outcome) => {
    const b2 = endOf(x);
    const rest = x.upTo && b2 < x.b && !x.src ? newMark('review', b2 + 1, x.b) : null;
    const was = rec.resume;
    endSession(rest ?? (was && was.a >= x.a && was.b <= x.b ? null : was));
    void act(outcomeChange(before, x, h.day, wird)).catch(() => {});
  };
  const wrote = useRef(false);
  useEffect(() => {
    if (wrote.current) return;
    wrote.current = true;
    write(o);
  });
  const set = (x: Partial<Outcome>) => {
    const next = { ...o, ...x };
    setRec({ ...rec, o: next });
    write(next);
  };
  const saveNote = () => {
    if (note.trim() !== o.note.trim()) set({ note });
  };
  const go = (f: () => void) => () => { saveNote(); f(); };
  useBack(go(leave));
  const takeBack = () => {
    void act(undoChange(change, wird)).then(() => {
      endSession(rec.resume);
      say('أُلغي ما سُجّل، وعدت إلى الجلسة');
      onBack();
    }, () => {});
  };

  const seg: Seg = [a, b];
  const K = useMemo(() => keptOf(st), [st]);
  const learn = o.status === 'learn';
  const isNew = o.k === 'new';
  const pools = useMemo(() => ({ near: nearPool(st, K), all: [nearPool(st, K), farPool(st, K), ...st.cycles.filter(isLive).map((c) => cyclePool(c, K))] }), [st, K]);
  const soon = isNew && !learn && some(both([seg], pools.near));
  const unknown = !isNew && !mostlyKept(before, seg);
  const gain = gained(change);
  const queue = o.upTo ? [] : m.q;
  const item = plan.items[0];
  const next = queue.length
    ? { t: passage(...queue[0]), go: () => onNext(markOf(m.k, queue, o.src)) }
    : item ? { t: passages(item.segs), go: () => onNext(itemMark(item)) } : null;
  const spots = spotsOf(h.docs, a, b);
  const nStumbles = spots.filter((x) => x.stumble).length;
  const similar = useMemo(() => PAIRS.filter((x) => touches(x, [[a, b]]) && asks(x)).length, [a, b]);
  const [x, y] = [pageNo(a), pageNo(o.b)];
  const stopped = Math.min(rec.maxPage, y - 1);
  // The take the app listened to, if there was one: its notes can be read again, and the student may
  // add the ayat of its memorization mistakes to his stumbles. Nothing is added, and nothing rated, for him.
  const heard = useMemo(() => (rec.heard ? summarize(rec.heard.take) : null), [rec.heard]);
  const [notesOpen, setNotesOpen] = useState(false);
  const toMark = heard ? hifzAyat(heard).filter((g) => g >= a && g <= b && !stumbled(h.docs, g)) : [];
  const addStumbles = () => {
    const n = toMark.length;
    toMark.forEach((g) => toggleStumble(g, true));
    say(`${n > 2 && n % 100 <= 10 ? 'أُضيفت' : 'أُضيف'} ${nSpots(n)} إلى تعثّراتك`);
  };
  const said = [nStumbles && `${nSpots(nStumbles)} للتعثر`, note.trim() && 'ملاحظة', o.later && 'موعد'].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1 }}>
      <Page
        head={<Head title={learn ? 'بقي قيد الحفظ' : isNew ? 'سُجّل حفظك' : 'سُجّلت مراجعتك'} onBack={go(leave)} end={<Link t="تراجع" onPress={takeBack} />} />}
        foot={next ? <><Btn big t={`التالي: ${next.t}`} onPress={go(next.go)} /><Btn soft t="يكفي الآن" onPress={go(leave)} /></> : <Btn big t="تم" onPress={go(leave)} />}
      >
        <View style={{ alignItems: 'center', gap: 4, paddingVertical: 6 }} accessibilityLiveRegion="polite">
          <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: C.okBg, alignItems: 'center', justifyContent: 'center' }}><Ic name="check" size={28} color={C.okInk} /></View>
          <Txt weight="display" size={20} align="center" color={C.primaryTeal} style={{ alignSelf: 'stretch', lineHeight: 34 }}>
            {learn ? `تعود إلى ${passage(a, b)} لاحقًا` : isNew ? (gain ? `أضفت ${nAyatObj(gain)} إلى محفوظك` : `جدّدت حفظ ${passage(a, b)}`) : `${rec.tested ? 'سمّعت' : 'راجعت'} ${passage(a, b)}`}
          </Txt>
          {o.rn ? <Mut align="center">{`كرّرته ${nTimesObj(o.rn)}`}</Mut> : null}
          {rec.tested && rec.peeks ? <Mut align="center">{`كشفت النص ${nTimesObj(rec.peeks)}`}</Mut> : null}
          {heard ? <Link t={notesLine(heard)} onPress={() => setNotesOpen(true)} /> : null}
          {!next && hasWard(st, h.day) ? <P align="center">أتممت ورد اليوم، تقبّل الله منك.</P> : soon ? <Mut align="center">تراجعه غدًا ضمن وردك.</Mut> : null}
        </View>

        {!isNew && y > x && (o.upTo || stopped < y) && stopped >= x ? (
          <Card>
            <P>{o.upTo ? `سُجّل حتى آخر صفحة ${ar(o.upTo)}.` : 'سُجّل المقطع كله.'}</P>
            <Btn soft t={o.upTo ? 'بل أتممته كله' : `وقفت عند آخر صفحة ${ar(stopped)}`} onPress={() => { setP(x); set({ upTo: o.upTo ? 0 : stopped }); }} />
          </Card>
        ) : null}
        {asksWhere(before, o) ? (
          <Card>
            <P>من أين تكمل حفظك في المرة القادمة؟</P>
            <Choice L={[[0, 'من موضعي السابق'], [1, 'من هنا']]} v={o.move ? 1 : 0} onPick={(v) => set({ move: v === 1 })} />
          </Card>
        ) : null}
        {unknown ? (
          <Card>
            <P>{o.status === 'kept' ? 'أُضيف هذا المقطع إلى محفوظك.' : 'هذا المقطع ليس في محفوظك.'}</P>
            <Btn soft t={o.status === 'kept' ? 'إلغاء الإضافة' : 'أضفه إلى محفوظي'} onPress={() => set({ status: o.status === 'kept' ? '' : 'kept' })} />
          </Card>
        ) : null}
        {similar && !learn ? <Li icon="copy" t="اختبر نفسك في متشابهات المقطع" d={`${nSpots(similar)}، في دقيقة أو دقيقتين`} onPress={go(() => run(examSimilar(a, b)))} /> : null}

        {savedOf(h.recs).filter((r) => r.event_id === o.id).map((r) => <Card key={r.id}><RecBox r={r} /></Card>)}
        <H3>كيف كان حفظك؟ <Mut>اختياري</Mut></H3>
        <Choice L={RATINGS} v={o.self || null} onPick={(v) => set({ self: (o.self === v ? 0 : v) as SelfRating })} />

        <Fold t="أضف تفاصيل" d={said || (isNew ? 'ما زلت أحفظه، أو أين تعثرت' : 'أين تعثرت، أو ملاحظة')} {...folds.is('det')}>
          {() => (
            <>
              {isNew ? <Choice L={[['kept', 'حفظته'], ['learn', 'ما زلت أحفظه']]} v={o.status === 'learn' ? 'learn' : 'kept'} onPick={(status) => set({ status, ...(status === 'learn' ? { later: 0, move: false } : {}) })} /> : null}
              {toMark.length ? <Btn soft icon="plus" t="أضف مواضع أخطاء الحفظ إلى تعثّراتي" onPress={addStumbles} /> : null}
              <P>المس الآية التي تعثرت فيها:</P>
              {text ? <Stumbles text={text} from={Math.max(a, pageSeg(p)[0])} to={Math.min(b, pageSeg(p)[1])} /> : null}
              {pageNo(b) > x ? <Pager at={p - x} n={pageNo(b) - x + 1} next="الصفحة التالية" go={(i) => setP(x + i)} /> : null}
              {spots.map((n) => <Li key={n.g} t={`آية ${ar(nOf(n.g))}`} d={n.note ? noteText(n.note) : 'أضف ملاحظة على الآية'} onPress={() => setNoteAt(n.g)} end={<Ic name="edit-3" size={17} />} />)}
              <Field label="ملاحظة عامة على الجلسة" v={note} onChange={setNote} onBlur={saveNote} lines={2} />
              {!learn && size(both([seg], K)) && !covered(seg, pools.all) ? (
                <><P>موعد لمراجعته:</P><Chips L={LATER} on={(d) => d === o.later} onPick={(d) => set({ later: o.later === d ? 0 : d })} /></>
              ) : null}
            </>
          )}
        </Fold>
      </Page>
      <NoteSheet g={noteAt} onClose={() => setNoteAt(null)} />
      <ResultsSheet open={notesOpen} s={heard} onClose={() => setNotesOpen(false)} onDone={() => setNotesOpen(false)} />
    </View>
  );
}

/** The passage itself; a touch on a word or a number marks the whole ayah. */
function Stumbles({ text, from, to }: { text: readonly string[]; from: number; to: number }) {
  const docs = useHifz((s) => s.docs);
  const session = useMemo<SessionWords>(() => {
    const L = spotsOf(docs, from, to).filter((x) => x.stumble);
    const on = (g: number) => toggleStumble(g, true);
    return {
      mask: new WordMask((g) => (stumbled(docs, g) ? 'stumble' : 'plain')),
      marks: new Map<number, AyahMark>(L.map((x) => [x.g, { stumble: true }])),
      onWord: (w) => on(w[0][0]),
      onAyah: on,
    };
  }, [docs, from, to]);
  return <View style={{ backgroundColor: C.paper, borderRadius: 14, paddingVertical: 10 }}><Ayat text={text} from={from} to={to} level={1} session={session} /></View>;
}
