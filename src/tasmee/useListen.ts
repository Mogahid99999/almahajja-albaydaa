/**
 * One listening take of the session: the microphone through the engine, the follower on every
 * chunk, and after «انتهيت» Quran Lab's readout on the whole take.
 *
 * No sound leaves the phone. Numbers of use are counted (usage.ts), and what was heard is written
 * into an improvement report only when the student shares them (share.ts).
 */
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';

import type { WordRef } from '@/hifz/wordMask';
import { noteReviewMoment } from '@/lib/storeReview';

import { quranLabTasmee as ql, type QlChunk, type QlToken } from '../../modules/quranlab-tasmee';
import { during } from './crash';
import { beginReports, report, REPORT } from './report';
import { engineReady, loadPassage, SITE_PRESET, whoNow, type PassageWord } from './engine';
import type { Edit, FollowResult } from './follow';
import { mergeVerdict, planSegments, type FinalMark, type TajweedNote } from './judge';
import { Opening } from './opening';
import { accept, blame, EASY, Follower, peek, startLive, step, type LiveMode, type LiveState } from './live';
import { throughCuts } from './cuts';
import { closeMic, openMic } from './micMode';
import { OWN, remoteNow, type Remote } from './remote';
import { canSay, say, spotOf, stopSaying } from './say';
import { pack, shareFail, shareTake, spell, type StopSeen } from './share';
import { freeOf, tune } from './tune';
import { noteTasmee } from './usage';
import { keepPassage } from './words';

/** One word of a finished take: where it is on the page, and what was found in it. */
export type TakeWord = { g: number; w: number; text: string; also?: WordRef[]; mark: FinalMark; edits: Edit[]; tajweed: TajweedNote[] };
/** A finished take, small enough to keep beside its recording. */
export type TakeResult = {
  a: number;
  b: number;
  words: TakeWord[];
  /** Words that were slipped in while reciting (whatever came after), and words revealed on request. */
  slips: number[];
  peeked: number[];
  /** Words the app said aloud: after a silence («فُتح عليك»), and after a mistake not put right. */
  told?: number[];
  voiced?: number[];
  /** Words he said he had read right when the app stopped him, and what it had heard: they are no mistakes. */
  disputed?: { k: number; heard: string }[];
  /** How many words of the passage were reached. */
  read: number;
  /** Per word: when it began in the take, in ms (null when not read). */
  startMs: (number | null)[];
  /** The model's names of its sounds, for the explanations. */
  tokens: string[];
  seconds: number;
};

export type ListenPhase = 'idle' | 'preparing' | 'on' | 'judging' | 'done' | 'off';
export type Listen = {
  phase: ListenPhase;
  words: readonly PassageWord[];
  live: LiveState;
  /** The model being downloaded the first time: 0..1, or null. */
  progress: number | null;
  /** The download was cut: it goes on by itself once there is a connection. */
  waiting: boolean;
  /** Seconds of the take under way. */
  now: () => number;
  /** When the engine began hearing (the phone's clock), for lining a recording up with it. */
  startedAt: number;
  result: TakeResult | null;
  /** Why listening is not available this time, said once. */
  offReason: string | null;
  start: () => Promise<void>;
  finish: () => Promise<void>;
  /** Stops and forgets the take. */
  cancel: () => void;
  peekWord: () => void;
  peekAyah: () => void;
  /** «قرأتها صحيحة»: the word he is stopped at is let through. */
  dispute: () => void;
};

export const OFF_MIC = 'لم يُسمح باستخدام الميكروفون، فالتسميع اليدوي متاح كما هو.';
export const OFF_ENGINE = 'تعذّر تشغيل الاستماع الآن، فالتسميع اليدوي متاح كما هو.';
export const OFF_DOWNLOAD = 'تعذّر تنزيل ملفات الاستماع. تحقّق من اتصالك ثم أعد المحاولة، والتسميع اليدوي متاح كما هو.';
/** Quran Lab gives its model only to installs it can verify, and refuses some older phones: trying again does not help. */
export const OFF_PHONE = 'التسميع الذكي غير متاح على هذا الهاتف حاليًا، والتسميع اليدوي متاح كما هو.';
/** The update restarted the app from within, and only opening it anew gives the engine back (./held.ts). */
export const OFF_REOPEN = 'أغلق التطبيق تمامًا ثم افتحه ليعود الاستماع، والتسميع اليدوي متاح كما هو.';
/** Pure: what the student is told when listening could not start. */
export const offFor = (why: string): string =>
  /attestation_required|integrity_failed/i.test(why) ? OFF_PHONE : /download|network|not on this device/i.test(why) ? OFF_DOWNLOAD : /already has a TajweedClient/i.test(why) ? OFF_REOPEN : OFF_ENGINE;
export const OFF_LEFT = 'توقف الاستماع عند خروجك من التطبيق، ولم يُسجَّل شيء.';
const AWAKE = 'tasmee-listen';
const REACT_MS = 400;
/** Long enough for a small motor to be felt. */
const BUZZ_MS = 130;
/** Test builds only: the take is written to the phone's log as it was heard, so a report from the field can be replayed. Never set in a store build. */
const DUMP = process.env.EXPO_PUBLIC_TASMEE_DUMP === '1';
function dump(x: unknown): void {
  const text = JSON.stringify(x);
  const id = Date.now();
  const n = Math.ceil(text.length / 3000);
  for (let i = 0; i < n; i++) console.log(`TASMEE_DUMP ${id} ${i + 1}/${n} ${text.slice(i * 3000, (i + 1) * 3000)}`);
}
/** The take's steps are kept for the phone's log or for the testers' report. */
const LOG = DUMP || REPORT;
const said = (e: unknown): string => String((e as { message?: unknown } | null)?.message ?? e).slice(0, 2000);

/** Without the readout: memorization only, as while reciting. */
const plain = (r: FollowResult): { marks: FinalMark[]; edits: Edit[][]; tajweed: TajweedNote[][] } => ({
  marks: r.marks.map((m) => (m === 'slip' ? 'ok' : m)),
  edits: r.edits.map((e, k) => (r.marks[k] === 'wrong' ? e : [])),
  tajweed: r.marks.map(() => []),
});
/** Pure: how many whole ayat are among the first `read` words. */
export function wholeAyat(words: readonly { g: number }[], read: number): number {
  let n = 0;
  for (let k = 0; k < Math.min(read, words.length); k++) if (words[k + 1]?.g !== words[k].g) n++;
  return n;
}
/** Sounds of a stop kept for its report: about the word and what led to it. */
const HEARD = 18;
const READ = new Set<FinalMark>(['ok', 'slip', 'wrong', 'tajweed']);
/**
 * The app's voice while it listens. `open`: after `after` seconds of silence it says the next
 * `words` words; `fix`: a mistake not put right in `tries` attempts is said.
 */
export type Voice = { open: boolean; after: number; words: number; fix: boolean; tries: number };
/** The most words said at one opening. */
export const OPEN_MAX = 15;
export const NO_VOICE: Voice = { open: false, after: 20, words: 1, fix: false, tries: 3 };

export function useListen(a: number, b: number, mode: LiveMode = EASY, voice: Voice = NO_VOICE): Listen {
  const [phase, setPhase] = useState<ListenPhase>('idle');
  const [words, setWords] = useState<readonly PassageWord[]>([]);
  const [live, setLive] = useState<LiveState>(() => startLive(0));
  const [progress, setProgress] = useState<number | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [result, setResult] = useState<TakeResult | null>(null);
  const [offReason, setOffReason] = useState<string | null>(null);

  const x = useRef({ phase: 'idle' as ListenPhase, words: [] as readonly PassageWord[], live: startLive(0), tokens: [] as QlToken[], follower: null as Follower | null, opening: null as Opening<QlToken> | null, skip: new Set<number>(), names: [] as string[], from: 0, due: false, run: 0, asking: false, last: { endMs: 0, at: 0 }, log: [] as unknown[] });
  const speaks = canSay() && (voice.open || voice.fix);
  const how = useRef(mode);
  how.current = { ...mode, ...(speaks && voice.fix ? { count: true } : null) };
  const says = useRef(voice);
  says.current = voice;
  /** What the voice keeps of this take. */
  const vo = useRef({ heardAt: 0, n: 0, speaking: false, tries: new Map<number, number>(), opens: new Map<number, number>(), told: new Set<number>(), voiced: new Set<number>() });
  /** The dashboard's settings as they were when the take began, and the words they let through. */
  const set = useRef<{ r: Remote; free: ReadonlySet<number> }>({ r: OWN, free: new Set() });
  /** Where the app stopped him in this take. */
  const stops = useRef(new Map<number, StopSeen>());
  /** For the testers' report: how long the engine took to be ready. */
  const took = useRef({ readyMs: 0 });
  /** How far behind the microphone each result came, in ms. */
  const lags = useRef<number[]>([]);
  /** The app's last moves to the front and away, for the report of a take given up. */
  const seen = useRef<[string, number][]>([]);
  useEffect(() => beginReports(), []);
  /** If the app fails during a take, the take goes with the report: it is what shows the fault again. */
  useEffect(() => {
    const take = () => {
      const c = x.current;
      if (c.phase !== 'on' && c.phase !== 'judging') return null;
      return { a, b, x: { v: 1, phase: c.phase, ms: c.last.endMs, hold: how.current.hold, next: c.live.next, stuck: c.live.stuck, furthest: c.live.furthest, floor: c.live.floor, opened: c.live.words.filter((w) => w === 'peeked').length, t: pack(c.tokens) } };
    };
    during.take = take;
    return () => { if (during.take === take) during.take = null; };
  }, [a, b]);
  const go = (p: ListenPhase) => {
    x.current.phase = p;
    setPhase(p);
  };
  const show = (s: LiveState) => {
    x.current.live = s;
    // Drawn again only when something the student sees has changed: a result comes three times a second.
    setLive((p) => (p.next === s.next && p.stuck === s.stuck && p.slips.size === s.slips.size && p.words.length === s.words.length && p.words.every((w, k) => w === s.words[k]) ? p : s));
  };
  /** Every sound of the student, and those of the recitation itself: the استعاذة is not part of it. */
  const sounds = () => x.current.tokens.filter((t) => !x.current.skip.has(t.id));
  const heard = (done = false) => x.current.opening?.pass(sounds(), soon(), done) ?? sounds();
  /** The take's time now, and a moment more: what the student says before he can answer a stop is not his answer to it. */
  const soon = () => x.current.last.endMs + (Date.now() - x.current.last.at) + REACT_MS;

  useEffect(() => {
    if (!ql) return;
    const follow = () => {
      const c = x.current;
      c.due = false;
      if (c.phase !== 'on' || !c.follower) return;
      // While the app speaks the microphone hears the app: nothing is weighed until it has ended.
      if (vo.current.speaking) return;
      const tok = heard();
      const ms = tok.map((t) => t.firstMs);
      const { state, buzz, tried } = step(c.live, c.follower.feed(tok.map((t) => t.id), how.current.hold ? { ms, floor: c.live.floor, next: c.live.next } : undefined), ms, { ...how.current, lenient: set.current.r.lenient, free: set.current.free }, soon());
      const at = buzz ?? tried;
      if (at !== null) {
        const was = stops.current.get(at);
        const said = spell(tok.slice(-HEARD).map((t) => c.names[t.id] ?? ''));
        stops.current.set(at, was ? { ...was, tries: was.tries + 1 } : { k: at, ms: c.last.endMs, tries: 1, heard: said, how: 'left' });
      }
      if (buzz !== null) {
        // The module's own pulse where it has one; the plain one otherwise.
        let felt = false;
        try { felt = !!ql?.buzz?.(BUZZ_MS); } catch { /* the plain one below */ }
        if (!felt) Vibration.vibrate(BUZZ_MS);
      }
      const n = sounds().length;
      if (n > vo.current.n) vo.current.heardAt = Date.now();
      vo.current.n = n;
      if (LOG) c.log.push({ step: tok.length, next: state.next, stuck: state.stuck, maybe: state.maybe, floor: state.floor, buzz });
      show(state);
      // A mistake he did not put right in his attempts — or one shown to him at once — is said.
      if (tried !== null && canSay() && says.current.fix && !vo.current.speaking) {
        const n = (vo.current.tries.get(tried) ?? 0) + 1;
        vo.current.tries.set(tried, n);
        if (n >= says.current.tries || state.words[tried] === 'missed') speakRef.current([tried], 'voiced');
      }
    };
    const subs = [
      ql.addListener('onProgress', (e) => setProgress(e.total > 0 ? Math.min(1, e.done / e.total) : null)),
      ql.addListener('onChunk', (c: QlChunk) => {
        const cur = x.current;
        if (cur.phase !== 'on' && cur.phase !== 'judging') return;
        cur.tokens = cur.tokens.slice(0, c.from).concat(c.tokens);
        cur.last = { endMs: c.endMs, at: Date.now() };
        if (cur.from && lags.current.length < 6000) lags.current.push(Date.now() - cur.from - c.endMs);
        if (LOG) cur.log.push({ chunk: c.index, from: c.from, endMs: c.endMs, wallMs: c.wallMs, late: cur.from ? Date.now() - cur.from - c.endMs : null, tokens: c.tokens.map((t) => [t.id, t.firstMs, t.lastMs]) });
        // Chunks that pile up while one is being followed are followed together.
        if (cur.phase === 'on' && !cur.due) {
          cur.due = true;
          setTimeout(follow, 0);
        }
      }),
      // The take ended by itself (a call, another app took the microphone): judge what was heard.
      ql.addListener('onEvent', (e) => {
        if (e.type !== 'ended' || x.current.phase !== 'on') return;
        // The iPhone's module tells it of the app being left before AppState does.
        if (e.reason === 'background') leftRef.current();
        else void finishRef.current();
      }),
    ];
    return () => subs.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The phone's sound goes back to playing once no take is under way. */
  const quiet = () => closeMic(() => x.current.phase !== 'on' && x.current.phase !== 'preparing');
  const cancel = useCallback(() => {
    x.current.run++;
    stopSaying();
    if (x.current.phase === 'on' || x.current.phase === 'preparing' || x.current.phase === 'judging') {
      ql?.cancel();
      quiet();
    }
    void deactivateKeepAwake(AWAKE);
    x.current.tokens = [];
    x.current.follower = null;
    setResult(null);
    setOffReason(null);
    show(startLive(x.current.words.length));
    go('idle');
  }, []);

  const off = (why: string) => {
    stopSaying();
    ql?.cancel();
    quiet();
    void deactivateKeepAwake(AWAKE);
    setOffReason(why);
    go('off');
  };

  const start = useCallback(async () => {
    const c = x.current;
    if (!ql || c.phase === 'preparing' || c.phase === 'on' || c.phase === 'judging') return;
    const run = ++c.run;
    setResult(null);
    setOffReason(null);
    setWaiting(false);
    go('preparing');
    const t0 = Date.now();
    c.from = 0;
    try {
      // Asked for by name here: screens that only carry the session (and their tests) do not load the audio module for it.
      const { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } = require('expo-audio') as typeof import('expo-audio');
      let perm = await getRecordingPermissionsAsync();
      if (!perm.granted) {
        // The system's question covers the app for a moment; that is not the student leaving.
        c.asking = true;
        try {
          perm = await requestRecordingPermissionsAsync();
        } finally {
          // The app's return is told a moment after the answer.
          setTimeout(() => { c.asking = false; }, 600);
        }
      }
      if (run !== c.run) return;
      if (!perm.granted) {
        report(2, { why: 'mic', a, b });
        return off(OFF_MIC);
      }
      const [info, ws] = await throughCuts(
        async () => [await engineReady(whoNow()), await loadPassage(a, b)] as const,
        () => run === c.run,
        (on) => { if (run === c.run) setWaiting(on); },
      );
      if (run !== c.run) return;
      c.words = ws;
      c.skip = new Set([info.blank, info.wordBar]);
      c.names = info.tokens;
      c.tokens = [];
      c.last = { endMs: 0, at: Date.now() };
      c.log = [];
      set.current = { r: remoteNow(), free: freeOf(ws, remoteNow().skip) };
      stops.current = new Map();
      lags.current = [];
      c.follower = new Follower(ws);
      c.opening = new Opening(ws);
      vo.current = { heardAt: Date.now(), n: 0, speaking: false, tries: new Map(), opens: new Map(), told: new Set(), voiced: new Set() };
      // The words the app may have to say are fetched to the phone now, while there may be a connection.
      if (canSay() && (says.current.open || says.current.fix)) keepPassage(a, b);
      setWords(ws);
      setProgress(null);
      show(startLive(ws.length));
      // He left while the engine was being made ready (the first time it downloads): the microphone
      // is not opened behind his back, and nothing is held against him — he starts again when back.
      if (AppState.currentState !== 'active' && !c.asking) {
        report(2, { why: 'away', a, b, afterMs: Date.now() - t0, states: seen.current });
        setProgress(null);
        return go('idle');
      }
      await openMic();
      if (run !== c.run) return;
      await ql.start('mic', null);
      if (run !== c.run) return void ql.cancel();
      c.from = Date.now();
      took.current.readyMs = c.from - t0;
      vo.current.heardAt = Date.now();
      void activateKeepAwakeAsync(AWAKE).catch(() => {});
      go('on');
    } catch (e) {
      const why = said(e);
      report(2, { why: 'engine', at: 'start', a, b, afterMs: Date.now() - t0, error: why });
      void noteTasmee({ fails: 1 });
      void shareFail(a, b, why);
      // The engine's files come from the network the first time: say so when that is what failed.
      if (run === c.run) off(offFor(why));
    }
  }, [a, b]);

  const finish = useCallback(async () => {
    const c = x.current;
    if (!ql || c.phase !== 'on' || !c.follower) return;
    const run = c.run;
    const seconds = (Date.now() - c.from) / 1000;
    stopSaying();
    go('judging');
    void deactivateKeepAwake(AWAKE);
    const t1 = Date.now();
    let readout: string | null = null;
    let measured: { madd: unknown[]; sites: unknown[] } | null = null;
    try {
      await ql.finish();
      quiet();
      // Let «جارٍ فحص قراءتك…» be drawn before the work.
      await new Promise((r) => setTimeout(r, 30));
      if (run !== c.run) return;
      const tok = heard(true);
      const r = c.follower.feed(tok.map((t) => t.id));
      let v = plain(r);
      try {
        const plan = planSegments(c.words, r, tok);
        if (plan.segments.length) {
          const j = await ql.judge(plan.segments, SITE_PRESET);
          v = mergeVerdict(c.words, r, plan, j, { experimental: false, heard: tok.map((t) => t.id), times: tok, more: set.current.r.lenient === 2 ? 1 : 0 });
          // For the reports: what the engine measured, said to the student or not.
          const n2 = (x: number) => Math.round(x * 100) / 100;
          measured = {
            madd: j.segments.flatMap((sg, si) => (sg.tajweed.madd ?? []).map((m) => [plan.at[si][m.pos]?.[0] ?? -1, m.cls, m.count, n2(m.ratio), m.flagged ? 1 : 0])),
            sites: j.segments.flatMap((sg, si) => sg.sites.flatMap((st) => (st.flag ? [[plan.at[si][st.pos]?.[0] ?? -1, plan.at[si][st.pos]?.[1] ?? -1, st.flag.cls, n2(st.flag.fused), n2(st.flag.margin), st.exp, st.flag.got]] : []))),
          };
        }
      } catch (e) {
        // The readout failed: the memorization marks still stand.
        readout = said(e);
      }
      if (run !== c.run) return;
      // What the dashboard withheld, and the words he said he had read right.
      const mine = [...stops.current.values()].filter((s) => s.how === 'disputed');
      v = tune(v, r, set.current.r, new Set([...set.current.free, ...mine.map((s) => s.k)]));
      const peeked = c.live.words.flatMap((w, k) => (w === 'peeked' ? [k] : []));
      if (DUMP) dump({ a, b, words: c.words, skip: [...c.skip], log: c.log, follow: r, marks: v.marks, slips: [...c.live.slips], peeked });
      if (REPORT) {
        const late = c.log.flatMap((l) => (typeof (l as { late?: unknown }).late === 'number' ? [(l as { late: number }).late] : [])).sort((p, q) => p - q);
        report(1, {
          a, b, seconds, from: c.from, words: c.words.length, heard: tok.length,
          mode: how.current, voice: says.current,
          buzz: (() => { try { return ql?.buzzState?.() ?? null; } catch { return null; } })(),
          readyMs: took.current.readyMs, judgeMs: Date.now() - t1, readout, measured,
          // How far the engine ran behind the microphone, in ms.
          late: late.length ? { n: late.length, mid: late[late.length >> 1], most: late[late.length - 1] } : null,
          marks: v.marks, edits: v.edits, tajweed: v.tajweed, slips: [...c.live.slips], peeked,
          told: [...vo.current.told], voiced: [...vo.current.voiced],
          skip: [...c.skip], follow: r, log: c.log,
          // The words as the follower had them, as far as he got and a little more: a take can then be replayed exactly.
          forms: c.words.slice(0, Math.min(c.words.length, c.live.furthest + 12)).map((w) => w.forms),
        });
      }
      let read = 0;
      v.marks.forEach((m, k) => { if (READ.has(m) || c.live.words[k] === 'peeked') read = k + 1; });
      setResult({
        a,
        b,
        words: c.words.map((w, k) => ({ g: w.g, w: w.w, text: w.text, ...(w.also ? { also: w.also } : null), mark: v.marks[k] ?? 'pending', edits: v.edits[k] ?? [], tajweed: v.tajweed[k] ?? [] })),
        slips: [...c.live.slips].sort((p, q) => p - q),
        peeked,
        ...(vo.current.told.size ? { told: [...vo.current.told].sort((p, q) => p - q) } : null),
        ...(vo.current.voiced.size ? { voiced: [...vo.current.voiced].sort((p, q) => p - q) } : null),
        ...(mine.length ? { disputed: mine.map(({ k, heard: h }) => ({ k, heard: h })) } : null),
        read,
        startMs: r.span.map(([i]) => (i >= 0 && tok[i] ? tok[i].firstMs : null)),
        tokens: c.names,
        seconds,
      });
      const ayat = wholeAyat(c.words, read);
      const seenStops = [...stops.current.values()].map((s): StopSeen => (s.how === 'disputed' ? s : { ...s, how: vo.current.voiced.has(s.k) ? 'voiced' : peeked.includes(s.k) ? 'peeked' : s.k < read ? 'read' : 'left' }));
      if (ayat > 0) noteReviewMoment(); // asked once he has left the session
      void noteTasmee({ takes: 1, ayat, words: read, sec: seconds, stops: seenStops.length });
      const lag = lags.current.sort((p, q) => p - q);
      void shareTake({
        a, b, ayat, words: read, stops: seenStops.length, ...(lag.length ? { late: lag[lag.length >> 1] } : null),
        x: {
          v: 1, sec: Math.round(seconds), most: lag[lag.length - 1] ?? null, ready: took.current.readyMs, judge: Date.now() - t1, readout,
          hold: how.current.hold, voice: [says.current.open ? 1 : 0, says.current.fix ? 1 : 0, says.current.tries],
          stops: seenStops.map((s) => ({ g: c.words[s.k].g, w: c.words[s.k].w, word: c.words[s.k].text, ms: s.ms, tries: s.tries, how: s.how, heard: s.heard })),
          notes: v.marks.flatMap((m, k) => (m === 'wrong' || m === 'skipped' || m === 'slip' || v.tajweed[k]?.length ? [{ g: c.words[k].g, w: c.words[k].w, word: c.words[k].text, mark: m, edits: v.edits[k], madd: v.tajweed[k] }] : [])),
          // The mark of each word he reached, and the engine's own measures behind them (word, class, value …).
          marks: v.marks.slice(0, read).map((m) => m[0]).join(''),
          m: measured,
          t: pack(tok),
        },
      }, mine.map((s) => ({ g: c.words[s.k].g, w: c.words[s.k].w, word: c.words[s.k].text, heard: s.heard })));
      go('done');
    } catch (e) {
      report(2, { why: 'engine', at: 'finish', a, b, seconds, error: said(e) });
      void noteTasmee({ fails: 1 });
      void shareFail(a, b, said(e));
      if (run === c.run) off(OFF_ENGINE);
    }
  }, [a, b]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const reveal = (ks: number[]) => {
    if (x.current.phase !== 'on' || !ks.length) return;
    show(peek(x.current.live, ks, soon(), how.current));
    if (LOG) x.current.log.push({ peek: ks, floor: x.current.live.floor });
  };
  const at = () => {
    const s = x.current.live;
    return s.stuck ?? s.next;
  };
  /**
   * The app says these words. They are memorization mistakes of the take, and what the microphone
   * hears of them is not the student's. With `hold` they stay hidden and he is asked to read them;
   * otherwise they are shown.
   */
  const speak = (ks: number[], why: 'told' | 'voiced') => {
    const c = x.current;
    if (c.phase !== 'on' || !ks.length || vo.current.speaking) return;
    vo.current.speaking = true;
    for (const k of ks) vo.current[why].add(k);
    const hold = how.current.hold;
    if (hold) show(blame(c.live, ks, soon(), how.current));
    else reveal(ks);
    // Said once: from now every attempt that fails has it said again.
    for (const k of ks) vo.current.tries.set(k, says.current.tries - 1);
    if (LOG) c.log.push({ say: ks, why });
    const run = c.run;
    // The engine does not hear the app's voice: after it, it often misses the same word from him.
    void say(ks.map((k) => spotOf(c.words, k)), (on) => {
      try { ql?.hush?.(on); } catch { /* it hears the app, as before */ }
      if (LOG) c.log.push({ hush: on, wallMs: Date.now() - c.from });
    }).then(() => {
      vo.current.speaking = false;
      vo.current.heardAt = Date.now();
      if (run === c.run && c.phase === 'on') show((how.current.hold ? blame : peek)(c.live, [], soon(), how.current));
    });
  };
  const speakRef = useRef(speak);
  speakRef.current = speak;
  // A long silence: the app opens for him, as a teacher would.
  useEffect(() => {
    if (phase !== 'on' || !canSay() || !voice.open) return;
    const t = setInterval(() => {
      const c = x.current;
      if (c.phase !== 'on' || vo.current.speaking || Date.now() - vo.current.heardAt < says.current.after * 1000) return;
      const k = at();
      const ks: number[] = [];
      // Still silent at the same word: one word more each time.
      const again = vo.current.opens.get(k) ?? 0;
      vo.current.opens.set(k, again + 1);
      const want = Math.min(OPEN_MAX, says.current.words + again);
      for (let i = k; i < c.words.length && ks.length < want; i++) {
        if (c.live.words[i] !== 'hidden' && c.live.words[i] !== 'slip') break;
        // Words drawn as one on the page are said once.
        if (!ks.length || c.words[i].g !== c.words[ks[ks.length - 1]].g || c.words[i].w !== c.words[ks[ks.length - 1]].w) ks.push(i);
      }
      // Nothing left to open: wait as long again before looking.
      if (!ks.length) return void (vo.current.heardAt = Date.now());
      speakRef.current(ks, 'told');
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, voice.open]);

  const peekWord = useCallback(() => {
    const k = at();
    if (k < x.current.words.length) reveal([k]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const peekAyah = useCallback(() => {
    const { words: ws, live: s } = x.current;
    const k = at();
    if (k >= ws.length) return;
    reveal(ws.flatMap((w, i) => (w.g === ws[k].g && (s.words[i] === 'hidden' || s.words[i] === 'slip') ? [i] : [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dispute = useCallback(() => {
    const c = x.current;
    const k = c.live.stuck;
    if (c.phase !== 'on' || k === null || vo.current.speaking) return;
    const s = stops.current.get(k) ?? { k, ms: c.last.endMs, tries: 1, heard: '', how: 'left' as const };
    stops.current.set(k, { ...s, how: 'disputed' });
    vo.current.voiced.delete(k);
    vo.current.told.delete(k);
    vo.current.heardAt = Date.now();
    show(accept(c.live, k, soon(), how.current));
    if (LOG) c.log.push({ dispute: k });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Leaving the app: the take is given up and the microphone released.
  const left = () => {
    x.current.run++;
    report(2, { why: 'left', a, b, afterMs: Date.now() - x.current.from, heard: x.current.tokens.length, states: seen.current });
    off(OFF_LEFT);
  };
  const leftRef = useRef(left);
  leftRef.current = left;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      seen.current = [...seen.current.slice(-7), [s, Date.now()]];
      // Only a take being heard is given up: while the engine is still being made ready there is nothing to release.
      if (s === 'background' && !x.current.asking && x.current.phase === 'on') leftRef.current();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The screen goes.
  useEffect(() => () => {
    stopSaying();
    if (x.current.phase === 'on' || x.current.phase === 'preparing' || x.current.phase === 'judging') {
      ql?.cancel();
      closeMic(() => true);
    }
    void deactivateKeepAwake(AWAKE);
  }, []);

  const now = useCallback(() => (x.current.phase === 'on' ? (Date.now() - x.current.from) / 1000 : 0), []);
  return useMemo(
    () => ({ phase, words, live, progress, waiting, now, startedAt: x.current.from, result, offReason, start, finish, cancel, peekWord, peekAyah, dispute }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phase, words, live, progress, waiting, result, offReason, start, finish, cancel, peekWord, peekAyah, dispute],
  );
}
