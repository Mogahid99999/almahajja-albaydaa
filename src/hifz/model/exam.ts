/**
 * What the student did in the exams, read from the events alone: marks, what
 * keeps going wrong, and where the next exam should look. An exam is an activity:
 * it never changes what is memorized, its strength, the portion or a comparison.
 */
import type { ExamMode, ExamRecord, HifzEvent, QuizAnswer } from '../engine/events';
import { inOrder } from '../engine/events';
import { keyOf, SHAPES, typeOf, TYPES, type ExamType, type Question } from '../engine/exam';
import { suraOf, suraStart } from '../engine/quran';
import { norm, type Segs } from '../engine/segs';
import { quizResults, type PairResult } from '../engine/similar';

/** A question as it is kept: [shape, g, x, y, the right one, the chosen one, …choices]. */
export type Row = readonly number[];
/** `picked`: the choice's index, −1 for «لا أعرف». For touched words 1 right, 0 wrong, and the words in place of the choices. */
export const toRow = (q: Question, picked: number, words: readonly number[] = []): number[] =>
  [SHAPES.indexOf(q.k), q.g, q.x, q.y, q.k === 'mtd' ? 1 : q.a, picked, ...(q.k === 'mtd' ? words : q.o)];
export type Answered = { q: Question; picked: number; ok: boolean; words: number[] };
/** Null for a shape made by a later version of the app. */
export function ofRow(r: Row): Answered | null {
  const k = SHAPES[r[0]];
  if (!k) return null;
  const [, g, x, y, a, picked, ...rest] = r;
  return k === 'mtd'
    ? { q: { k, g, x, y, o: [], a: 0 }, picked, ok: picked === 1, words: rest }
    : { q: { k, g, x, y, o: rest, a }, picked, ok: picked === a, words: [] };
}
export const answersOf = (x: ExamRecord): Answered[] => x.q.flatMap((r) => ofRow(r) ?? []);

/** An exam under way: on this phone only, until it ends. */
export type LiveExam = { id: string; m: ExamMode; t?: string; L: Question[]; done: number[][]; /** Seconds so far. */ dur: number; /** Minutes allowed, and when it began. */ lim?: number; at?: number; lv?: ExamRecord['lv'] };
/** Minutes to choose from; without one there is no limit. */
export const LIMITS = [5, 10, 15, 30] as const;
/** Or any number of them the student writes. */
export const MAX_LIMIT = 180;
/** Seconds it has taken. With a limit the clock goes on while the app is closed, as in a real exam, and a phone clock set back gives no time back. It stops at the last answer. */
export const spentOf = (x: LiveExam, now: number): number =>
  x.lim && x.at !== undefined && x.done.length < x.L.length ? Math.min(x.lim * 60, Math.max(x.dur, (now - x.at) / 1000)) : x.dur;
/** Seconds left, null without a limit. */
export const leftOf = (x: LiveExam, now: number): number | null => (x.lim ? x.lim * 60 - spentOf(x, now) : null);
export const timeUp = (x: LiveExam, now: number): boolean => x.done.length < x.L.length && leftOf(x, now) === 0;
/** What is written when it ends, or is left for another. Nothing answered, nothing written, unless the time ran out. */
export function examEvent(x: LiveExam, day: number, now: number): HifzEvent | null {
  const out = timeUp(x, now);
  if (!x.done.length && !out) return null;
  const exam: ExamRecord = { v: 1, m: x.m, ...(x.t ? { t: x.t } : {}), n: x.L.length, q: x.done, ...(x.lim ? { lim: x.lim } : {}), ...(out ? { out } : {}), ...(x.lv ? { lv: x.lv } : {}) };
  return { id: x.id, day, kind: 'quiz', exam, dur: Math.max(1, Math.round(spentOf(x, now))), edited_at: 0 };
}

export type Exam = { e: HifzEvent; x: ExamRecord };
/** Oldest first. */
export const examsOf = (events: readonly HifzEvent[]): Exam[] =>
  events.filter((e) => e.exam && !e.deleted).sort(inOrder).map((e) => ({ e, x: e.exam! }));
/** `n`: what the mark is out of: the questions answered, or all of them when the time ran out. `bad`, `idk` («لا أعرف») and `none` (not reached) are never mixed. How fast it went is no part of it. */
export type Mark = { n: number; ok: number; bad: number; idk: number; none: number };
export function markOf(x: ExamRecord): Mark {
  const L = answersOf(x);
  const ok = L.filter((y) => y.ok).length;
  const idk = L.filter((y) => y.picked < 0).length;
  const none = Math.max(0, x.n - x.q.length);
  return { n: L.length + (x.out ? none : 0), ok, idk, bad: L.length - ok - idk, none };
}
export const share = (m: Pick<Mark, 'n' | 'ok'>): number => (m.n ? m.ok / m.n : 0);
export function byType(L: readonly Answered[]): { t: ExamType; n: number; ok: number }[] {
  return TYPES.map((t) => {
    const of = L.filter((y) => typeOf(y.q.k) === t);
    return { t, n: of.length, ok: of.filter((y) => y.ok).length };
  }).filter((x) => x.n);
}

// ── Mistakes ──
export type Mistake = { key: string; q: Question; wrong: number; /** Right answers in a row since. */ run: number; day: number };
/** Still open: wrong once wants one right answer after it, wrong more than once wants two in a row. The most repeated first. */
export function mistakesOf(exams: readonly Exam[]): Mistake[] {
  const all = new Map<string, Mistake>();
  for (const { e, x } of exams)
    for (const { q, ok } of answersOf(x)) {
      const key = keyOf(q);
      const was = all.get(key);
      if (ok) {
        if (was) was.run++;
      } else all.set(key, { key, q, wrong: (was?.wrong ?? 0) + 1, run: 0, day: e.day });
    }
  return [...all.values()].filter((m) => m.run < Math.min(2, m.wrong)).sort((a, b) => b.wrong - a.wrong || b.day - a.day);
}
/** What was asked in the last exams, to ask something else. */
export const recentKeys = (exams: readonly Exam[], last = 8): Set<string> => new Set(exams.slice(-last).flatMap(({ x }) => answersOf(x).map((y) => keyOf(y.q))));

/** A few ayat around each, inside its sura: what to go over after an exam. «تتابع السور» has no place in the text. */
export const placesOf = (L: readonly Question[], around = 2): Segs =>
  norm(L.filter((q) => q.k !== 'ord').map((q) => [Math.max(suraStart(suraOf(q.g)), q.g - around), Math.min(suraStart(suraOf(q.g) + 1) - 1, q.g + around)] as const));

/** How the student does in each two similar ayat, whichever exam asked about them. */
export const similarResults = (events: readonly HifzEvent[]): Map<string, PairResult> =>
  quizResults(events.map((e) => {
    if (!e.exam) return e;
    const quiz = answersOf(e.exam).flatMap(({ q, ok }): QuizAnswer[] =>
      typeOf(q.k) === 'mt' ? [{ a: Math.min(q.g, q.x), b: Math.max(q.g, q.x), ty: q.k === 'mtd' ? 'dif' : q.k === 'mts' ? 'sur' : 'cpl', ok }] : []);
    return { ...e, quiz };
  }));
