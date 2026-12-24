/**
 * One listening take of the session: the microphone through the engine, the follower on every
 * chunk, and after «انتهيت» Quran Lab's readout on the whole take.
 *
 * Nothing leaves the phone from here, and nothing is kept: the caller decides what to keep.
 */
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Vibration } from 'react-native';

import type { WordRef } from '@/hifz/wordMask';

import { quranLabTasmee as ql, type QlChunk, type QlToken } from '../../modules/quranlab-tasmee';
import { engineReady, loadPassage, SITE_PRESET, whoNow, type PassageWord } from './engine';
import type { Edit, FollowResult } from './follow';
import { mergeVerdict, planSegments, type FinalMark, type TajweedNote } from './judge';
import { Follower, peek, startLive, step, type LiveState } from './live';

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
};

export const OFF_MIC = 'لم يُسمح باستخدام الميكروفون، فالتسميع اليدوي متاح كما هو.';
export const OFF_ENGINE = 'تعذّر تشغيل الاستماع الآن، فالتسميع اليدوي متاح كما هو.';
export const OFF_LEFT = 'توقف الاستماع عند خروجك من التطبيق، ولم يُسجَّل شيء.';
const AWAKE = 'tasmee-listen';

/** Without the readout: memorization only, as while reciting. */
const plain = (r: FollowResult): { marks: FinalMark[]; edits: Edit[][]; tajweed: TajweedNote[][] } => ({
  marks: r.marks.map((m) => (m === 'slip' ? 'ok' : m)),
  edits: r.edits.map((e, k) => (r.marks[k] === 'wrong' ? e : [])),
  tajweed: r.marks.map(() => []),
});
const READ = new Set<FinalMark>(['ok', 'slip', 'wrong', 'tajweed']);

export function useListen(a: number, b: number): Listen {
  const [phase, setPhase] = useState<ListenPhase>('idle');
  const [words, setWords] = useState<readonly PassageWord[]>([]);
  const [live, setLive] = useState<LiveState>(() => startLive(0));
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<TakeResult | null>(null);
  const [offReason, setOffReason] = useState<string | null>(null);

  const x = useRef({ phase: 'idle' as ListenPhase, words: [] as readonly PassageWord[], live: startLive(0), tokens: [] as QlToken[], follower: null as Follower | null, skip: new Set<number>(), names: [] as string[], from: 0, due: false, run: 0, asking: false });
  const go = (p: ListenPhase) => {
    x.current.phase = p;
    setPhase(p);
  };
  const show = (s: LiveState) => {
    x.current.live = s;
    setLive(s);
  };
  const heard = () => x.current.tokens.filter((t) => !x.current.skip.has(t.id));

  useEffect(() => {
    if (!ql) return;
    const follow = () => {
      const c = x.current;
      c.due = false;
      if (c.phase !== 'on' || !c.follower) return;
      const { state, buzz } = step(c.live, c.follower.feed(heard().map((t) => t.id)));
      if (buzz !== null) Vibration.vibrate(70);
      show(state);
    };
    const subs = [
      ql.addListener('onProgress', (e) => setProgress(e.total > 0 ? Math.min(1, e.done / e.total) : null)),
      ql.addListener('onChunk', (c: QlChunk) => {
        const cur = x.current;
        if (cur.phase !== 'on' && cur.phase !== 'judging') return;
        cur.tokens = cur.tokens.slice(0, c.from).concat(c.tokens);
        // Chunks that pile up while one is being followed are followed together.
        if (cur.phase === 'on' && !cur.due) {
          cur.due = true;
          setTimeout(follow, 0);
        }
      }),
      // The take ended by itself (a call, another app took the microphone): judge what was heard.
      ql.addListener('onEvent', (e) => {
        if (e.type === 'ended' && x.current.phase === 'on') void finishRef.current();
      }),
    ];
    return () => subs.forEach((s) => s.remove());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = useCallback(() => {
    x.current.run++;
    if (x.current.phase === 'on' || x.current.phase === 'preparing' || x.current.phase === 'judging') ql?.cancel();
    void deactivateKeepAwake(AWAKE);
    x.current.tokens = [];
    x.current.follower = null;
    setResult(null);
    setOffReason(null);
    show(startLive(x.current.words.length));
    go('idle');
  }, []);

  const off = (why: string) => {
    ql?.cancel();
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
    go('preparing');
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
      if (!perm.granted) return off(OFF_MIC);
      const info = await engineReady(whoNow());
      const ws = await loadPassage(a, b);
      if (run !== c.run) return;
      c.words = ws;
      c.skip = new Set([info.blank, info.wordBar]);
      c.names = info.tokens;
      c.tokens = [];
      c.follower = new Follower(ws);
      setWords(ws);
      setProgress(null);
      show(startLive(ws.length));
      await ql.start('mic', null);
      if (run !== c.run) return void ql.cancel();
      c.from = Date.now();
      void activateKeepAwakeAsync(AWAKE).catch(() => {});
      go('on');
    } catch {
      if (run === c.run) off(OFF_ENGINE);
    }
  }, [a, b]);

  const finish = useCallback(async () => {
    const c = x.current;
    if (!ql || c.phase !== 'on' || !c.follower) return;
    const run = c.run;
    const seconds = (Date.now() - c.from) / 1000;
    go('judging');
    void deactivateKeepAwake(AWAKE);
    try {
      await ql.finish();
      // Let «جارٍ فحص قراءتك…» be drawn before the work.
      await new Promise((r) => setTimeout(r, 30));
      if (run !== c.run) return;
      const tok = heard();
      const r = c.follower.feed(tok.map((t) => t.id));
      let v = plain(r);
      try {
        const plan = planSegments(c.words, r, tok);
        if (plan.segments.length) v = mergeVerdict(c.words, r, plan, await ql.judge(plan.segments, SITE_PRESET), { experimental: false });
      } catch {
        // The readout failed: the memorization marks still stand.
      }
      if (run !== c.run) return;
      const peeked = c.live.words.flatMap((w, k) => (w === 'peeked' ? [k] : []));
      let read = 0;
      v.marks.forEach((m, k) => { if (READ.has(m) || c.live.words[k] === 'peeked') read = k + 1; });
      setResult({
        a,
        b,
        words: c.words.map((w, k) => ({ g: w.g, w: w.w, text: w.text, ...(w.also ? { also: w.also } : null), mark: v.marks[k] ?? 'pending', edits: v.edits[k] ?? [], tajweed: v.tajweed[k] ?? [] })),
        slips: [...c.live.slips].sort((p, q) => p - q),
        peeked,
        read,
        startMs: r.span.map(([i]) => (i >= 0 && tok[i] ? tok[i].firstMs : null)),
        tokens: c.names,
        seconds,
      });
      go('done');
    } catch {
      if (run === c.run) off(OFF_ENGINE);
    }
  }, [a, b]);
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const reveal = (ks: number[]) => {
    if (x.current.phase === 'on' && ks.length) show(peek(x.current.live, ks));
  };
  const at = () => {
    const s = x.current.live;
    return s.stuck ?? s.next;
  };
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

  // Leaving the app: the take is given up and the microphone released.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background' && !x.current.asking && (x.current.phase === 'on' || x.current.phase === 'preparing')) {
        x.current.run++;
        off(OFF_LEFT);
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The screen goes.
  useEffect(() => () => {
    if (x.current.phase === 'on' || x.current.phase === 'preparing' || x.current.phase === 'judging') ql?.cancel();
    void deactivateKeepAwake(AWAKE);
  }, []);

  const now = useCallback(() => (x.current.phase === 'on' ? (Date.now() - x.current.from) / 1000 : 0), []);
  return useMemo(
    () => ({ phase, words, live, progress, now, startedAt: x.current.from, result, offReason, start, finish, cancel, peekWord, peekAyah }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [phase, words, live, progress, result, offReason, start, finish, cancel, peekWord, peekAyah],
  );
}
