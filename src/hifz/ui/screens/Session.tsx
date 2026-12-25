/**
 * The session (prototype: f.js sess). The text first, one row of tools.
 * Leaving never asks: what was begun keeps its place, and what was not
 * approved changes nothing.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
// Its scrolling and the swipe between pages settle natively which of them a touch is.
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { sheetHeight } from '@/components/mushaf/MushafFrame';
import { MushafPage, type AyahMark, type SessionWords } from '@/components/mushaf/MushafPage';
import { Txt } from '@/components/ui';
import { useTasmeeAi } from '@/hooks/useTasmeeAi';
import { tajweedPack, toMB, type PackState } from '@/mushaf/pack';
import { FONT_LEVELS } from '@/mushaf/store';
import { useQuranText } from '@/mushaf/text';
import { keepResult } from '@/tasmee/keep';
import { leadIn, summarize, type Item } from '@/tasmee/results';
import { useRemote } from '@/tasmee/remote';
import { answerShare, ASKS, canComplain, closedShare, complain, loadShare, useShare } from '@/tasmee/share';
import { useListen, type TakeResult } from '@/tasmee/useListen';

import type { Folded } from '../../engine/fold';
import { newId, type WirdDoc } from '../../engine/events';
import { faces } from '../../engine/segs';
import { HIDE_ALL, HIDE_LEVELS, hideRule, newOutcome, nextHidden, REP_STEPS, type Mark, type Outcome } from '../../model/session';
import { sourceOf } from '../../model/suggest';
import { stepIn } from '../../model/wird';
import { ar, minSec, nNotes, nOf, nTimes, nTimesObj, pageNo, pageSeg, passage } from '../../model/words';
import { endSession, keepPlace, say, setPrefs, spotsOf, useHifz, wirdOf, type Spot, type View as Look } from '../../store';
import { attach, savedOf } from '../../recording';
import { RecPlayer } from '../../recording/Player';
import { useTake } from '../../recording/useTake';
import { canListen } from '../../recite/files';
import { stopListening, useListening } from '../../recite/listen';
import { ListenBar, listenFrom } from '../../recite/ui';
import { WordMask } from '../../wordMask';
import { Ayat } from '../ayah';
import { askPick, leave, markOf, openSession, swapTo, takeMark } from '../go';
import { Btn, C, Chips, Fit, Ic, IconBtn, Li, Link, Mut, Row, Seg, Sheet, Step, Tog, Two, useBack, useTop, type Icon } from '../kit';
import { SMART_TEST, sourceName, START } from '../names';
import { liveLooks, reviewRule } from '../listen/kind';
import { ComplaintSheet, type About } from '../listen/ComplaintSheet';
import { ListenReady, ListenStatus } from '../listen/ListenDock';
import { ResultsSheet } from '../listen/ResultsSheet';
import { ReviewStrip } from '../listen/ReviewStrip';
import { ShareSheet } from '../listen/ShareSheet';
import { WhySheet } from '../listen/WhySheet';
import { AyahSheet, noteText, NoteSheet } from '../notes';
import { Swipe } from '../Swipe';
import { useHafsFont, useMushaf } from '../useMushaf';
import { Done } from './Done';

const VIEWS = [['page', 'الصفحة'], ['flow', 'نص أكبر'], ['ayah', 'آية آية']] as const;
export const SIZES = ['صغير', 'متوسط', 'كبير', 'كبير جدًا'];
/** The title fits beside two buttons: «من» goes, «إلى» is a dash. */
const shortName = (a: number, b: number) => passage(a, b).replace(/^من /, '').replace(' إلى ', ' – ');

/** Seconds in front of the screen. */
function useClock(sec: number) {
  const c = useRef({ spent: sec, from: Date.now() });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const x = c.current;
      if (s === 'active') x.from ||= Date.now();
      else if (x.from) c.current = { spent: x.spent + (Date.now() - x.from) / 1000, from: 0 };
    });
    return () => sub.remove();
  }, []);
  return useMemo(() => ({
    now: () => c.current.spent + (c.current.from ? (Date.now() - c.current.from) / 1000 : 0),
    set: (spent: number) => void (c.current = { spent, from: Date.now() }),
  }), []);
}
/** What was recorded, and the state it is worked out from. */
/** A take the app listened to: its notes, its recording if one was kept, and how long after the engine the recording began. */
export type Heard = { take: TakeResult; rec: string | null; offsetMs: number };
export type Recorded = { before: Folded; wird: WirdDoc | null; resume: Mark | null; o: Outcome; m: Mark; tested: boolean; peeks: number; maxPage: number; heard?: Heard | null };

export default function Session() {
  const [first] = useState(takeMark);
  useEffect(() => {
    if (!first) swapTo('');
  }, [first]);
  return first ? <Run first={first} /> : null;
}

function Run({ first }: { first: Mark }) {
  const h = useHifz();
  const { prefs, docs } = h;
  const { text } = useQuranText();
  const font = useHafsFont();
  const look = useMushaf();
  const { bottom } = useSafeAreaInsets();
  const clock = useClock(first.sec);

  const [m, setM] = useState<Mark>(() => ({ ...first, id: first.id ?? newId() }));
  const take = useTake();
  const taped = savedOf(h.recs).find((r) => r.event_id === m.id);
  const [rec, setRec] = useState<Recorded | null>(null);
  const [tool, setTool] = useState<'' | 'hide' | 'reps' | 'listen'>(first.lv ? 'hide' : '');
  const toolNow = useRef(tool);
  toolNow.current = tool;
  const [two, setTwo] = useState(false);
  const [told, setTold] = useState(false);
  const [quietNotes, setQuietNotes] = useState(false);
  const [sheet, setSheet] = useState<'' | 'view' | 'notes'>('');
  const [ayah, setAyah] = useState<number | null>(null);
  const [noteAt, setNoteAt] = useState<number | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  /** How much was done here: nothing done, nothing kept. */
  const did = useRef({ acts: h.resume?.a === first.a && h.resume.b === first.b ? 1 : 0, peeks: 0, tested: false, maxPage: first.p, sec: first.sec });
  const [mask] = useState(() => new WordMask());
  const { a, b } = m;
  const level = m.test ? HIDE_ALL : m.lv;

  // ── The smart تسميع: the app listens, shows each word as it is said, and stops at a slip ──
  const ai = useTasmeeAi();
  const listen = useListen(a, b, useMemo(() => ({ hold: prefs.listenHold, again: prefs.listenBuzz === 'again', reveal: !prefs.listenHold }), [prefs.listenHold, prefs.listenBuzz]), useMemo(() => ({ open: prefs.listenOpen, after: prefs.listenOpenSecs, words: prefs.listenOpenWords, fix: prefs.listenFix, tries: prefs.listenFixTries }), [prefs.listenOpen, prefs.listenOpenSecs, prefs.listenOpenWords, prefs.listenFix, prefs.listenFixTries]));
  /** This تسميع goes today's way (the student chose it, or listening could not start). */
  const [manual, setManual] = useState(false);
  /** After a take: its sheet, or the pages with its notes on them. */
  const [after, setAfter] = useState<'sheet' | 'pages'>('sheet');
  const [noteNo, setNoteNo] = useState(0);
  const [why, setWhy] = useState<Item | null>(null);
  const [playing, setPlaying] = useState(false);
  const heard = useRef<Heard | null>(null);
  // Turned off from the dashboard while a take is under way: that take goes on to its end.
  const smart = (ai.available || listen.phase !== 'idle') && m.test && !manual && !rec;
  const listening = smart && (listen.phase === 'preparing' || listen.phase === 'on' || listen.phase === 'judging');
  /** The student begins the take himself (his setting): the text is hidden and the app waits for «ابدأ». */
  const ready = smart && listen.phase === 'idle' && prefs.listenGo !== 'auto';
  const result = smart && listen.phase === 'done' ? listen.result : null;
  const summary = useMemo(() => (result ? summarize(result) : null), [result]);
  // Asked once, before the first take: whether what the app hears may be told to the administration.
  const wanted = useRemote((r) => r.now.ask && r.now.collect);
  const share = useShare();
  const [later, setLater] = useState(false);
  useEffect(() => void loadShare(), []);
  const asking = smart && listen.phase === 'idle' && wanted && !later && (!share.loaded || (share.answer === null && share.seen < ASKS));
  const [about, setAbout] = useState<About | null>(null);
  const mode = useRef({ listening: listening || ready, result, summary });
  mode.current = { listening: listening || ready, result, summary };
  const takeNow = useRef(take);
  takeNow.current = take;

  useLayoutEffect(() => {
    if (text) mask.reset(result ? reviewRule(result, a, b) : hideRule(text, a, b, level));
  }, [text, mask, a, b, level, result, listening]);
  useLayoutEffect(() => {
    if (listening && listen.phase !== 'preparing') liveLooks(listen.words, listen.live).forEach((refs, look) => mask.set(refs, look));
  }, [mask, listening, listen.phase, listen.words, listen.live]);
  // With «مباشرة» in the settings it begins by itself, once the text is hidden.
  const startListening = listen.start;
  const auto = prefs.listenGo === 'auto';
  useEffect(() => {
    if (smart && auto && !asking && listen.phase === 'idle' && text) void startListening();
  }, [smart, auto, asking, listen.phase, text, startListening]);
  // The take is recorded beside the engine when the phone allows two readers of the microphone; if not, there is simply no recording.
  useEffect(() => {
    const t = takeNow.current;
    if (listen.phase === 'on' && !t.state) void t.start({ session: latest.current.id!, a, b, quiet: true });
    if ((listen.phase === 'judging' || listen.phase === 'done') && t.state === 'on') void t.stop();
    if (listen.phase === 'done') {
      setAfter('sheet');
      setNoteNo(0);
      setPlaying(false);
    }
    if (listen.phase === 'off') {
      if (listen.offReason) say(listen.offReason);
      void t.drop().catch(() => {});
      setManual(true);
      listen.cancel();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listen.phase]);
  // The page, and the place on it, go with the word expected.
  const expected = listening && listen.phase !== 'preparing' ? listen.words[listen.live.stuck ?? listen.live.next]?.g : undefined;
  const expectedPage = expected === undefined ? 0 : pageNo(expected);
  useEffect(() => {
    if (expectedPage) setM((was) => (was.p === expectedPage ? was : { ...was, p: expectedPage, g: Math.max(was.a, pageSeg(expectedPage)[0]) }));
  }, [expectedPage]);

  const latest = useRef(m);
  latest.current = m;
  const worked = useCallback(() => did.current.acts > 0 || latest.current.rn > 0 || latest.current.p !== pageNo(latest.current.a) || clock.now() - did.current.sec > 20, [clock]);
  const markNow = useCallback((): Mark => ({ ...latest.current, sec: Math.round(clock.now()) }), [clock]);
  const open = !rec;
  useEffect(() => {
    did.current.maxPage = Math.max(did.current.maxPage, m.p);
    if (!open) return;
    const keep = () => worked() && keepPlace(markNow());
    keep();
    const t = setInterval(keep, 21_000);
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && keep());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, [m, open, worked, markNow]);

  const change = (x: Partial<Mark>) => {
    did.current.acts++;
    setM((was) => ({ ...was, ...x }));
  };
  const start = (next: Mark, acts = 0) => {
    stopListening();
    listen.cancel();
    heard.current = null;
    setManual(false);
    did.current = { acts, peeks: 0, tested: false, maxPage: next.p, sec: next.sec };
    clock.set(next.sec);
    if (text) mask.reset(hideRule(text, next.a, next.b, next.test ? HIDE_ALL : next.lv));
    setRec(null);
    setTool('');
    setTold(false);
    setTwo(false);
    setM({ ...next, id: next.id ?? newId() });
  };
  const exit = async () => {
    // A take the app was still listening to is given up; one already judged is kept with its notes.
    if (listening) {
      listen.cancel();
      await take.drop().catch(() => {});
    } else if (result) await keepTake();
    // What was recorded is never lost by leaving: it stays with the session left unfinished.
    else if (take.state) {
      did.current.acts++;
      await take.stop();
      await take.save().catch(() => {});
    }
    if (!worked()) endSession();
    else {
      const kept = markNow();
      endSession(kept);
      say('حُفظ مكانك لتكمله متى شئت', 'ارجع إليه', () => openSession(kept));
    }
    leave();
  };
  useBack(() => (rec ? leave() : void exit()));

  const finish = () => {
    stopListening();
    const { tested, peeks, maxPage } = did.current;
    const k = m.k === 'new' ? 'new' : tested ? 'test' : 'review';
    const o = newOutcome({ ...m, k }, clock.now());
    void attach(m.id!, o.id).catch(() => {});
    setRec({ before: h.st, wird: wirdOf(docs), resume: h.resume, o, m: { ...m, test: false, lv: 0 }, tested, peeks, maxPage, heard: heard.current });
  };
  const testOver = () => {
    did.current.tested = true;
    if (m.k !== 'new') return finish();
    setTold(true);
    change({ test: false, lv: 0 });
  };
  /** The judged take stays: its recording saved on the phone, its notes beside it. */
  const keepTake = async () => {
    const t = listen.result;
    if (!t) return;
    const r = take.state === 'done' ? take.rec : null;
    const offsetMs = r ? take.startedAt() - listen.startedAt : 0;
    if (r) {
      await take.save().catch(() => {});
      await keepResult(r.id, t, offsetMs).catch(() => {});
    }
    heard.current = { take: t, rec: r?.id ?? null, offsetMs };
  };
  const endTake = () => {
    did.current.acts++;
    void take.stop().then(listen.finish);
  };
  /** «أتممت» after a take: it is kept, and the session goes on as it does today. */
  const accept = () => void keepTake().then(() => {
    setWhy(null);
    stopListening();
    testOver();
    listen.cancel();
  });
  const redo = () => void take.drop().catch(() => {}).then(() => {
    setWhy(null);
    did.current.peeks = 0;
    listen.cancel();
  });
  /** Out of listening: `manual` keeps the text hidden for today's way, otherwise the text is shown again. */
  const stopSmart = (toManual: boolean) => void take.drop().catch(() => {}).then(() => {
    listen.cancel();
    if (toManual) setManual(true);
    else change({ test: false, lv: 0 });
  });
  const toNote = (i: number, open = false) => {
    const it = summary?.items[i];
    setAfter('pages');
    if (!it) return;
    setNoteNo(i);
    setM((was) => ({ ...was, p: pageNo(it.g), g: it.g }));
    if (open) setWhy(it);
  };
  /** The student's voice at a word of the take: from the word itself, or from the last word read before it. */
  const voiceAt = (k: number): { uri: string; at: number } | null => {
    const t = listen.result;
    const r = take.state === 'done' ? take.rec : null;
    if (!t || !r) return null;
    let i = k;
    while (i >= 0 && t.startMs[i] === null) i--;
    return i < 0 ? null : { uri: r.uri, at: Math.max(0, (t.startMs[i]! - (take.startedAt() - listen.startedAt)) / 1000) };
  };
  const record = () => {
    did.current.acts++;
    void take.start({ session: m.id!, a, b }).then((ok) => ok && !latest.current.test && change({ test: true, lv: 0 }));
  };
  const stopTake = () => void take.stop().then(() => change({ test: false, lv: 0 }));
  const dropTake = () => void take.drop().then((back) => {
    change({ test: true, lv: 0 });
    say('حُذف التسجيل', 'تراجع', () => { back(); change({ test: false, lv: 0 }); });
  });
  const saveTake = () => void take.save().then(() => { say('حُفظ التسجيل على هاتفك'); testOver(); }, () => say('تعذّر حفظ التسجيل. لم يُحذف، فحاول مرة أخرى.'));
  const reveal = (one: boolean) => {
    if (!text) return;
    const from = !m.test && prefs.view === 'ayah' ? m.g : Math.max(a, pageSeg(m.p)[0]);
    const words = nextHidden(text, mask.get, { a, b, from, one });
    if (!words.length) return;
    mask.set(words, 'plain');
    if (m.test) did.current.peeks++;
    change({ p: pageNo(words[0][0]), g: words[0][0] });
  };
  const marks = useMemo(() => new Map<number, AyahMark>(spotsOf(docs, a, b).map((s) => [s.g, { note: !!s.note, stumble: s.stumble }])), [docs, a, b]);
  // The reciter: the ayah he is at is shaded, and the page or ayah on the screen goes with him.
  const voice = useListening((l) => (l.state === 'on' || l.state === 'paused' || l.state === 'wait' ? l.g : null));
  const shade = prefs.hear.show && !m.test ? voice : null;
  useEffect(() => mask.setSaid(shade), [mask, shade]);
  useEffect(() => {
    if (voice === null) return;
    setM((was) => (voice < was.a || voice > was.b ? was : { ...was, g: voice, p: pageNo(voice) }));
  }, [voice]);
  useEffect(() => stopListening, []);
  const session = useMemo<SessionWords>(() => ({
    mask,
    marks,
    onWord: (words) => {
      const mine = words.filter(([g]) => g >= a && g <= b);
      if (!mine.length) return;
      // While the app listens the page answers to the voice alone; after it, a coloured word opens its note.
      if (mode.current.listening) return;
      const sum = mode.current.summary;
      if (sum && mode.current.result) {
        const t = mode.current.result;
        const at = sum.items.findIndex((it) => it.ks.some((k) => mine.some(([g, w]) => t.words[k].g === g && t.words[k].w === w)));
        if (at >= 0) {
          setNoteNo(at);
          setWhy(sum.items[at]);
        }
        return;
      }
      did.current.acts++;
      // With the listening bar open a press is for the reciter: he recites from that ayah; the text stays as it is.
      if (toolNow.current === 'listen' && !latest.current.test) return listenFrom(a, b, mine[0][0]);
      const hidden = mine.some(([g, w]) => mask.get(g, w) === 'hidden');
      if (hidden && latest.current.test) did.current.peeks++;
      mask.set(mine, hidden ? 'plain' : 'hidden');
    },
    onAyah: (g) => g >= a && g <= b && setAyah(g),
  }), [mask, marks, a, b]);

  if (rec) return <Done rec={rec} setRec={setRec} text={font ? text : null} onNext={(next) => start(next)} onBack={() => { void attach(rec.o.id, rec.m.id!).catch(() => {}); start({ ...rec.m, sec: rec.o.sec }, 1); }} />;

  const ayahView = prefs.view === 'ayah' && !m.test;
  const [x, y] = [pageNo(a), pageNo(b)];
  const [from, to] = ayahView ? [m.g, m.g] : [Math.max(a, pageSeg(m.p)[0]), Math.min(b, pageSeg(m.p)[1])];
  const notes = m.test || quietNotes ? [] : spotsOf(docs, from, to).filter((s) => s.note);
  const title = shortName(a, b);
  const main = m.test ? 'انتهيت' : m.k === 'new' ? 'حفظته' : 'أتممت';
  const repick = () => askPick({ k: 're', cur: [a, b], onPick: (L) => {
    const k = m.k === 'test' ? 'review' : m.k;
    start(markOf(k, L, L.length === 1 ? sourceOf(h.plan, k, L[0]) : ''));
  } });
  const setView = (v: Look) => {
    setPrefs({ view: v });
    setM((was) => (v === 'ayah' ? { ...was, g: pageNo(was.g) === was.p ? was.g : from } : { ...was, p: pageNo(was.g) >= x && prefs.view === 'ayah' ? pageNo(was.g) : was.p }));
  };
  const at = ayahView ? m.g - a : m.p - x;
  const count = ayahView ? b - a + 1 : y - x + 1;
  const turn = (i: number) => change(ayahView ? { g: a + i, p: pageNo(a + i) } : { p: x + i, g: Math.max(a, pageSeg(x + i)[0]) });
  const tip = m.test ? null : <Mut align="center" style={{ paddingVertical: 4 }}>المس رقم الآية لتكتب عليها ملاحظة.</Mut>;

  const flow = prefs.view !== 'page';
  const sheetOf = (i: number): ReactNode => {
    if (!text) return null;
    if (ayahView) {
      const g = a + i;
      return (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 14, paddingHorizontal: 12 }}>
          <Ayat text={text} from={two && g > a ? g - 1 : g} to={g} level={FONT_LEVELS[prefs.size + 1]} session={session} />
          {tip}
        </ScrollView>
      );
    }
    const p = x + i;
    const need = flow ? box.h : Math.max(box.h, sheetHeight(box.w));
    const page = <MushafPage page={p} mode={flow ? 'flex' : look.mode} level={prefs.size + 1} text={text} glyphs={look.glyphs} packUri={look.packUri} fontSet={look.fontSet} width={box.w} height={need} session={session} />;
    // On a page taller than its place the view follows the ayah being recited, or the note being read.
    const here = expected !== undefined && pageNo(expected) === p ? expected : result && pageNo(m.g) === p ? m.g : a;
    return flow ? page : <ToPassage y={startsAt(p, here, box.h, need)} room={box.h}>{page}{tip}</ToPassage>;
  };
  const paper = !text || !font || !box.w ? <ActivityIndicator color={C.primaryTeal} style={{ marginTop: 60 }} /> : (
    <Swipe key={`${a}.${b}.${ayahView}`} at={at} n={count} width={box.w} strict={ayahView || flow} nudge={!prefs.swiped} render={sheetOf}
      onTurn={(i) => { turn(i); if (!prefs.swiped) setPrefs({ swiped: true }); }} />
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.paper }}>
      <TopBar title={title} sub={[ai.available && m.k === 'test' ? SMART_TEST : START[m.k].t, sourceName(m.src, docs)].filter(Boolean).join(' · ')} onClose={() => void exit()} closeLabel="الخروج من الجلسة" onTitle={m.test || take.state ? undefined : repick}
        pages={count > 1 ? { at, n: count, ayat: ayahView, go: turn } : undefined}
        end={<Pressable onPress={() => setSheet('view')} accessibilityRole="button" accessibilityLabel="حجم الخط والمصحف" style={s.aa}><Txt size={18} weight="semibold" color={C.primaryTeal}>أأ</Txt></Pressable>} />
      {m.test ? null : <View style={{ paddingHorizontal: 12, paddingBottom: 4 }}><Seg L={VIEWS} v={prefs.view} onPick={setView} /></View>}
      <View style={{ flex: 1 }} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setBox({ w: Math.round(width), h: Math.round(height) }); }}>
        {paper}
        {count > 1 && !prefs.swiped ? (
          <View style={s.hint} pointerEvents="none">
            <Ic name="chevrons-right" size={17} color={C.onTealPrimary} />
            <Fit size={14} weight="medium" color={C.onTealPrimary}>{`اسحب إلى اليمين ${ayahView ? 'للآية التالية' : 'للصفحة التالية'}`}</Fit>
          </View>
        ) : null}
      </View>
      {result && after === 'pages' && summary?.items.length ? <ReviewStrip L={summary.items} at={noteNo} onGo={(i) => toNote(i)} onWhy={() => setWhy(summary.items[noteNo])} /> : null}
      {notes.length ? <NoteBar L={notes} onOpen={() => (notes.length > 1 ? setSheet('notes') : setNoteAt(notes[0].g))} onHide={() => { setQuietNotes(true); say('أُخفيت الملاحظات في هذه الجلسة', 'تراجع', () => setQuietNotes(false)); }} /> : null}

      <View style={[s.dock, { paddingBottom: 6 + bottom }]}>
        {told && !m.test ? <Mut align="center">إن أتقنته فاضغط «حفظته»، أو أعد التسميع.</Mut> : null}
        {listening ? (
          <>
            <ListenStatus l={listen} hold={prefs.listenHold} />
            <View style={{ flexDirection: 'row', gap: 7 }}>
              {listen.phase === 'on' ? (
                <>
                  <Tool icon="x" t="إلغاء" onPress={() => stopSmart(false)} />
                  <Tool icon="eye" t="اكشف كلمة" onPress={() => { did.current.peeks++; listen.peekWord(); }} />
                  <Tool icon="align-right" t="اكشف آية" onPress={() => { did.current.peeks++; listen.peekAyah(); }} />
                  <Tool main icon="check" t="انتهيت" onPress={endTake} />
                </>
              ) : listen.phase === 'preparing' ? <Tool icon="x" t="إلغاء" onPress={() => stopSmart(false)} /> : null}
            </View>
          </>
        ) : ready ? (
          <>
            <ListenReady />
            <View style={{ flexDirection: 'row', gap: 7 }}>
              <Tool icon="x" t="إلغاء" onPress={() => stopSmart(false)} />
              <Tool main icon="mic" t="ابدأ" onPress={() => void listen.start()} />
            </View>
          </>
        ) : result ? (
          <>
            {playing && take.state === 'done' && take.rec ? <RecPlayer key={take.rec.id} r={take.rec} /> : null}
            <View style={{ flexDirection: 'row', gap: 7 }}>
              <Tool icon="list" t="النتيجة" onPress={() => setAfter('sheet')} />
              {take.state === 'done' && take.rec ? <Tool icon="play" t="تسجيلك" on={playing} onPress={() => setPlaying(!playing)} /> : null}
              <Tool icon="rotate-ccw" t="أعد التسميع" onPress={redo} />
              <Tool main icon="check" t={m.k === 'new' ? 'تم' : 'أتممت'} onPress={accept} />
            </View>
          </>
        ) : <>
        {take.state === 'done' ? (
          <View style={{ gap: 7 }}>
            <Mut><Txt size={13.5} weight="semibold">توقف التسجيل، ولم يُحفظ بعد.</Txt> استمع إليه مع النص، ثم احفظه أو احذفه.</Mut>
            {take.rec ? <RecPlayer key={take.rec.id} r={take.rec} /> : null}
          </View>
        ) : m.test ? (
          <View style={{ gap: 8 }}>
            {take.state === 'on' ? <OnAir now={take.now} /> : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Mut style={{ flex: 1 }}>{taped ? `معك تسجيل محفوظ ${minSec(taped.seconds)}` : 'التسجيل اختياري، ويبقى على هاتفك.'}</Mut>
                <Pressable onPress={record} accessibilityRole="button" accessibilityLabel="سجّل صوتي" style={({ pressed }) => [s.record, pressed && { opacity: 0.75 }]}><View style={s.dot} /><Txt size={14.5} weight="semibold" color={C.bad}>سجّل صوتي</Txt></Pressable>
              </View>
            )}
            {ai.available && manual && !take.state ? <Link align="right" t="دع التطبيق يسمعك ويتابع معك" onPress={() => { setManual(false); void listen.start(); }} /> : null}
          <Two><Btn soft t="اكشف كلمة" onPress={() => reveal(true)} /><Btn soft t="اكشف آية" onPress={() => reveal(false)} /></Two>
          </View>
        ) : tool === 'listen' ? (
          <ListenBar a={a} b={b} from={ayahView ? m.g : Math.max(a, pageSeg(m.p)[0])} />
        ) : tool === 'hide' ? (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel="مقدار الإخفاء">
              {HIDE_LEVELS.map((t, i) => <HideStep key={t} t={t} i={i} on={m.lv === i} onPress={() => { if (i === m.lv && text) mask.reset(hideRule(text, a, b, i)); change({ lv: i }); }} />)}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}><Txt size={14} weight="semibold" style={{ lineHeight: 21 }}>{HIDE_LEVELS[m.lv]}</Txt><Mut size={12.5}>المس كلمة لكشفها أو إخفائها</Mut></View>
              {m.lv ? <Link t="اكشف آية" onPress={() => reveal(false)} /> : null}
            </View>
          </View>
        ) : tool === 'reps' ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <View style={s.count}>
              <Mut size={13}>كرّرت</Mut>
              <Step tight name="ما كرّرته" v={ar(m.rn)} onStep={(d) => { change({ rn: Math.min(99, Math.max(0, m.rn + d)) }); if (d > 0 && m.rp > 1 && m.rn + 1 === m.rp) say(`أتممت ${nTimesObj(m.rp)}. أكمل أو أنهِ الجلسة كما تشاء`); }} />
            </View>
            <View style={s.count}>
              <Mut size={13}>العدد المطلوب</Mut>
              <Step tight name="العدد المطلوب" v={nTimes(m.rp)} onStep={(d) => change({ rp: stepIn(REP_STEPS, m.rp, d) })} />
            </View>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 7 }}>
          {take.state === 'on' ? <><Tool icon="x" t="إلغاء" onPress={dropTake} /><Tool main icon="square" t="إيقاف التسجيل" onPress={stopTake} /></>
          : take.state === 'done' ? <><Tool icon="trash-2" t="احذفه" onPress={dropTake} /><Tool icon="rotate-ccw" t="أعده" onPress={() => void take.drop().then(record)} /><Tool main icon="check" t="احفظه" onPress={saveTake} /></>
          : <>
          {m.test ? <Tool icon="eye" t="أظهر النص" onPress={() => change({ test: false, lv: 0 })} /> : (
            <>
              {canListen() ? <Tool icon="headphones" t="استمع" on={tool === 'listen'} onPress={() => { setTool(tool === 'listen' ? '' : 'listen'); setTold(false); if (m.lv && tool === 'hide') change({ lv: 0 }); }} /> : null}
              <Tool icon="eye-off" t="أخفِ" on={tool === 'hide'} onPress={() => { const on = tool !== 'hide'; setTool(on ? 'hide' : ''); setTold(false); change({ lv: on ? 1 : 0 }); }} />
              <Tool icon="mic" t="سمّع" onPress={() => { stopListening(); setTool(''); setTold(false); setManual(false); did.current.peeks = 0; change({ test: true, lv: 0 }); }} />
              <Tool icon={m.rp > 1 && m.rn >= m.rp ? 'check' : 'repeat'} t="التكرار" on={tool === 'reps'} count={m.rp > 1 ? `${ar(m.rn)} من ${ar(m.rp)}` : m.rn ? ar(m.rn) : undefined}
                onPress={() => { setTool(tool === 'reps' ? '' : 'reps'); setTold(false); if (m.lv) change({ lv: 0 }); }} />
            </>
          )}
          <Tool main icon="check" t={main} onPress={m.test ? testOver : finish} />
          </>}
        </View>
        </>}
      </View>

      <ResultsSheet open={!!result && after === 'sheet'} s={summary} onClose={() => toNote(noteNo)} onRedo={redo} onReview={() => toNote(0)} onDone={accept} onItem={(i) => toNote(summary!.items.indexOf(i), true)}
        disputed={result?.disputed?.length} onComplain={result && canComplain() ? () => setAbout({}) : undefined} />
      <WhySheet i={result ? why : null} onClose={() => { setWhy(null); stopListening(); }} voice={why ? voiceAt(why.k) : null} reciter={canListen()} from={why && listen.result ? leadIn(listen.result, why) : 0}
        onComplain={canComplain() ? (i) => { const t = listen.result!.words[i.k]; setWhy(null); stopListening(); setAbout({ why: 'right', at: { g: t.g, w: t.w, word: t.text } }); } : undefined} />
      <ComplaintSheet about={result ? about : null} onClose={() => setAbout(null)} onSend={(c) => { setAbout(null); void complain(c); say('سُجّل بلاغك، ويُرسل حين يتوفر الاتصال. جزاك الله خيرًا'); }} />
      <ShareSheet open={asking && share.loaded} onAnswer={(yes) => { void answerShare(yes); if (yes) say('جزاك الله خيرًا'); }} onClose={() => { setLater(true); void closedShare(); }} />

      <Sheet open={sheet === 'view'} onClose={() => setSheet('')} title="الخط والمصحف" foot={<Btn t="تم" onPress={() => setSheet('')} />}>
        {prefs.view === 'page' ? <Mut>صفحة المصحف ثابتة الحجم لتبقى أسطرها كما في مصحف المدينة. لتكبير النص اختر «نص أكبر» أو «آية آية».</Mut> : <SizeRow />}
        {prefs.view === 'ayah' ? <Tog on={two} t="أظهر الآية التي قبلها" d="لتربط بينهما" onToggle={() => setTwo(!two)} /> : null}
        <MushafChoice />
      </Sheet>
      <Sheet open={sheet === 'notes'} onClose={() => setSheet('')} title="ملاحظاتك هنا">
        {notes.map((n) => <Li key={n.g} t={`الآية ${ar(nOf(n.g))}`} d={noteText(n.note!)} onPress={() => { setSheet(''); setNoteAt(n.g); }} end={<Ic name="edit-3" size={18} />} />)}
      </Sheet>
      <AyahSheet g={ayah} testing={m.test} onClose={() => setAyah(null)} onNote={(g) => { setQuietNotes(false); setNoteAt(g); }} />
      <NoteSheet g={noteAt} hideText={m.test} onClose={() => setNoteAt(null)} />
    </View>
  );
}

/** Recording: a dot that does not blink, and the time. */
function OnAir({ now }: { now: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={s.air} accessible accessibilityLabel="جارٍ التسجيل"><View style={s.dot} /><Txt size={14.5} weight="semibold" color={C.bad} style={{ flex: 1 }}>جارٍ التسجيل</Txt><Txt size={16} weight="semibold" color={C.bad}>{minSec(now())}</Txt></View>
  );
}

/**
 * Where on a page taller than its place the passage begins: part of the way down
 * by what comes before it; on a short phone the frame's own top is passed over.
 */
export function startsAt(p: number, a: number, room: number, need: number): number {
  const [first] = pageSeg(p);
  const before = a > first ? faces([[first, a - 1]]) : 0;
  if (before) return 30 + before * (need - 90) - 12;
  return room < 300 ? 30 + (nOf(Math.max(a, first)) === 1 ? need / 15 : 0) : 0;
}
export function ToPassage({ y, room, children }: { y: number; room: number; children: ReactNode }) {
  const ref = useRef<ScrollView>(null);
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo({ y, animated: false }), 30);
    return () => clearTimeout(t);
  }, [y, room]);
  return <ScrollView ref={ref} showsVerticalScrollIndicator={false} overScrollMode="never">{children}</ScrollView>;
}

// ── Pieces, used by the quizzes too ──
type Pages = { at: number; n: number; ayat: boolean; go: (i: number) => void };
export function TopBar({ title, sub, pages, onClose, closeLabel, onTitle, end }: { title: string; sub: string; pages?: Pages; onClose: () => void; closeLabel: string; onTitle?: () => void; end?: ReactNode }) {
  const top = useTop();
  const words = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
        <Fit weight="display" size={18} color={C.primaryTeal} numberOfLines={1} style={{ lineHeight: 30 }}>{title}</Fit>
        {onTitle ? <Ic name="chevron-down" size={17} /> : null}
      </View>
      {pages ? null : <Mut size={12.5} align="center" numberOfLines={1}>{sub}</Mut>}
    </>
  );
  return (
    <View style={[s.top, { paddingTop: top + 4 }]}>
      <IconBtn icon="x" size={21} label={closeLabel} onPress={onClose} style={s.round} />
      <View style={s.title}>
        {onTitle ? (
          <Pressable onPress={onTitle} hitSlop={{ bottom: 6 }} accessibilityRole="button" accessibilityLabel={`تغيير المقطع. الحالي: ${title}`} style={({ pressed }) => [s.titleBtn, pressed && { opacity: 0.7 }]}>{words}</Pressable>
        ) : (
          <View accessible accessibilityRole="header">{words}</View>
        )}
        {pages ? <Where sub={sub} {...pages} /> : null}
      </View>
      {end ?? <View style={{ width: 44 }} />}
    </View>
  );
}
/** Where one is in the passage. Pages are turned by a swipe; with a screen reader, by moving this value up and down. */
function Where({ sub, at, n, ayat, go }: Pages & { sub: string }) {
  const here = `${ayat ? '' : 'صفحة '}${ar(at + 1)} من ${ar(n)}`;
  return (
    <View style={s.where} accessible accessibilityRole="adjustable" accessibilityLabel={ayat ? 'الآية في المقطع' : 'الصفحة في المقطع'} accessibilityValue={{ text: here }}
      accessibilityActions={[{ name: 'increment', label: 'التالية' }, { name: 'decrement', label: 'السابقة' }]}
      onAccessibilityAction={(e) => { const i = at + (e.nativeEvent.actionName === 'increment' ? 1 : -1); if (i >= 0 && i < n) go(i); }}>
      <Mut size={12.5} numberOfLines={1} style={{ flexShrink: 1 }}>{`${sub} ·`}</Mut>
      <Fit size={12.5} weight="semibold" color={C.primaryTeal600}>{here}</Fit>
    </View>
  );
}
export function Pager({ at, n, next, go }: { at: number; n: number; next: string; go: (i: number) => void }) {
  return (
    <View style={s.pager}>
      <Arrow icon="chevron-right" t="السابقة" off={at <= 0} onPress={() => go(at - 1)} />
      <View style={{ flex: 1 }}>
        <Txt size={14} weight="medium" color={C.textSlate} align="center">{`${ar(at + 1)} من ${ar(n)}`}</Txt>
      </View>
      <Arrow icon="chevron-left" t={next} off={at >= n - 1} onPress={() => go(at + 1)} />
    </View>
  );
}
const Arrow = ({ icon, t, off, onPress }: { icon: Icon; t: string; off: boolean; onPress: () => void }) => (
  <Pressable onPress={onPress} disabled={off} hitSlop={{ top: 6, bottom: 2 }} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ disabled: off }} style={({ pressed }) => [s.arrow, off && { opacity: 0.25 }, pressed && { opacity: 0.6 }]}>
    <Ic name={icon} size={22} />
  </Pressable>
);
export function Tool({ icon, t, count, on, main, onPress }: { icon: Icon; t: string; /** In place of the icon. */ count?: string; on?: boolean; main?: boolean; onPress: () => void }) {
  const ink = main || on ? C.onTealPrimary : C.primaryTeal;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t} accessibilityValue={count ? { text: count } : undefined} accessibilityState={on === undefined ? undefined : { selected: on }} style={({ pressed }) => [s.tool, main && { backgroundColor: C.primaryTeal, flex: 1.5 }, on && { backgroundColor: C.primaryTeal600 }, pressed && { opacity: 0.75 }]}>
      <View style={{ height: 20, flexDirection: 'row', alignItems: 'center', gap: 3 }}>
        <Ic name={icon} size={count ? 13 : 18} color={ink} />
        {count ? <Fit size={12.5} weight="semibold" color={ink} style={{ lineHeight: 20 }}>{count}</Fit> : null}
      </View>
      <Txt size={13.5} weight="semibold" align="center" style={{ alignSelf: 'stretch' }} color={ink} numberOfLines={1}>{t}</Txt>
    </Pressable>
  );
}
const HideStep = ({ t, i, on, onPress }: { t: string; i: number; on: boolean; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={t} accessibilityState={{ checked: on }} style={[s.hide, on && { backgroundColor: C.primaryTeal }]}>
    {[0, 1, 2, 3].map((k) => <View key={k} style={{ width: 9, height: 4, borderRadius: 2, backgroundColor: on ? C.onTealPrimary : C.primaryTeal, opacity: 4 - k <= i ? 0.22 : 1 }} />)}
  </Pressable>
);
function NoteBar({ L, onOpen, onHide }: { L: Spot[]; onOpen: () => void; onHide: () => void }) {
  return (
    <View style={s.note}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`ملاحظتك على الآية ${ar(nOf(L[0].g))}: ${noteText(L[0].note!)}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Ic name="edit-3" size={17} color={C.hintInk} />
        <Txt size={14} color={C.hintInk} numberOfLines={2} style={{ flex: 1, lineHeight: 21 }}><Txt size={14} weight="semibold" color={C.hintInk}>{`آية ${ar(nOf(L[0].g))} `}</Txt>{noteText(L[0].note!)}</Txt>
        {L.length > 1 ? <Txt size={12.5} weight="medium" color={C.hintInk}>{nNotes(L.length)}</Txt> : null}
      </Pressable>
      <IconBtn icon="x" size={17} color={C.hintInk} label="إخفاء الملاحظات في هذه الجلسة" onPress={onHide} />
    </View>
  );
}
export function SizeRow() {
  const size = useHifz((x) => x.prefs.size);
  return <Row t="حجم النص"><Step name="حجم النص" v={SIZES[size]} onStep={(d) => setPrefs({ size: Math.min(3, Math.max(0, size + d)) })} /></Row>;
}
/** Seen in emulators, 2026-12-17: Android 10 draws the fonts' colours, Android 8 draws the same words in one colour. Android 9 was not tried. */
const NO_COLOURS = Platform.OS === 'android' && Number(Platform.Version) < 29;
/** The coloured pages are not on the phone yet: what that costs, and how far it got. */
function GetTajweed({ s: st, now }: { s: PackState; now: string }) {
  useEffect(() => void tajweedPack.initPack().then(() => tajweedPack.fetchDownloadSize()), []);
  if (st.state === 'checking' || st.state === 'verifying') return <Mut>جارٍ التجهيز…</Mut>;
  const total = 'total' in st && st.total ? st.total : null;
  const done = 'done' in st ? st.done : 0;
  const why = st.state !== 'paused' ? '' : {
    offline: 'لا اتصال بالإنترنت. ما نُزّل محفوظ. ',
    nospace: `المساحة في الهاتف لا تكفي، يلزم نحو ${ar(toMB(st.needBytes ?? 0))} م.ب. `,
    interrupted: 'توقف التنزيل، وما نُزّل محفوظ. ',
    error: 'تعذّر إكمال التنزيل، وما نُزّل محفوظ. ',
  }[st.reason];
  if (st.state === 'downloading')
    return (
      <View style={{ gap: 4 }}>
        <Mut>{`جارٍ تنزيل مصحف التجويد: ${ar(Math.floor((done / Math.max(1, st.total)) * 100))}٪. تظهر الصفحة الآن ${now}.`}</Mut>
        <Link t="أوقف التنزيل" align="right" onPress={tajweedPack.stopPackDownload} />
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      <Mut>{`${why}${why ? '' : 'يُنزَّل مرة واحدة ثم يعمل دون إنترنت. '}تظهر الصفحة الآن ${now}.`}</Mut>
      <Btn t={done ? 'أكمل التنزيل' : total ? `نزّل مصحف التجويد (${ar(toMB(total))} م.ب)` : 'نزّل مصحف التجويد'} icon="download" soft onPress={() => void tajweedPack.startPackDownload()} />
    </View>
  );
}
export function MushafChoice() {
  const want = useHifz((x) => x.prefs.mushaf);
  const { mode, fontSet } = useMushaf();
  const coloured = tajweedPack.usePackStore((x) => x.status);
  const L = [['print', 'مصحف المدينة'], ['tajweed', 'مصحف التجويد'], ['simple', 'الخط المبسّط']] as const;
  return (
    <View style={{ gap: 6 }}>
      <Mut>مصحف الصفحة</Mut>
      <Chips L={L.filter(([k]) => k !== 'tajweed' || (!NO_COLOURS && coloured.state !== 'unsupported'))} on={(k) => k === want} onPick={(mushaf) => setPrefs({ mushaf })} />
      {NO_COLOURS ? <Mut>مصحف التجويد الملوّن يحتاج أندرويد ١٠ أو أحدث.</Mut> : null}
      {want === 'tajweed' && coloured.state !== 'ready' ? <GetTajweed s={coloured} now={mode === 'simple' ? 'بالخط المبسّط' : 'بمصحف المدينة'} /> : want === 'tajweed' && fontSet === 'tajweed' ? <Mut>ألوان مجمع الملك فهد لأحكام التجويد، على أسطر مصحف المدينة نفسها.</Mut> : want === 'print' && mode === 'simple' ? <Mut>لم تُنزَّل صفحات مصحف المدينة بعد، فتظهر الصفحة بالخط المبسّط. تنزّلها من شاشة «المصحف».</Mut> : <Mut>النص واحد فيها كلها، والأسطر نفسها.</Mut>}
    </View>
  );
}

const s = StyleSheet.create({
  record: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42, borderRadius: 21, paddingHorizontal: 15, backgroundColor: '#f6e3da' },
  dot: { width: 11, height: 11, borderRadius: 6, backgroundColor: C.bad },
  air: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 42, borderRadius: 14, paddingHorizontal: 14, backgroundColor: '#f6e3da' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingBottom: 5, backgroundColor: C.paper },
  round: { backgroundColor: C.surfaceInset },
  aa: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surfaceInset },
  title: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: 'center' },
  titleBtn: { minHeight: 36, justifyContent: 'center' },
  where: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: -4 },
  hint: { position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.primaryTealDeep, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 8 },
  pager: { flexDirection: 'row', alignItems: 'center', marginTop: -4 },
  arrow: { width: 56, height: 36, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.hint, paddingStart: 12, marginHorizontal: 10, marginBottom: 6, borderRadius: 13 },
  dock: { backgroundColor: C.bgSandRaised, borderTopWidth: 1, borderTopColor: C.borderSand, paddingHorizontal: 12, paddingTop: 7, gap: 7 },
  count: { flex: 1, alignItems: 'center', gap: 3 },
  tool: { flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: C.surfaceInset, alignItems: 'center', justifyContent: 'center', gap: 0, paddingHorizontal: 2 },
  hide: { flex: 1, height: 44, borderRadius: 12, backgroundColor: C.surfaceInset, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
});
