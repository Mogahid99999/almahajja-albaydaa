import type { Doc, DocKind } from '../../db/store';
import { EMPTY_SETUP, type HifzEvent } from '../../engine/events';
import { weekStart } from '../../engine/metrics';
import { fold } from '../../engine/fold';
import { weekday } from '../../engine/quran';
import { planKept, quranJourney, quranMetrics, readBit, readDays, readKey, similarBetter, weekHistory } from '../journey';
import { juzSeg } from '../words';

const T = weekStart(20_800) + 4; // a Wednesday
const EVERY = [0, 1, 2, 3, 4, 5, 6];
let n = 0;
const ev = (day: number, x: Partial<HifzEvent> = {}): HifzEvent => ({ id: `e${String(n++).padStart(5, '0')}`, day, kind: 'review', ks: [[0, 6]], self: 2, edited_at: 0, ...x }) as HifzEvent;
const doc = (kind: DocKind, key: string, body: unknown): [string, Doc] => [`${kind}:${key}`, { kind, key, body, edited_at: 1 }];
const facts = (events: HifzEvent[], L: [string, Doc][] = []) => ({ events, docs: new Map(L), st: fold(events, EMPTY_SETUP), day: T });
const metrics = (E: HifzEvent[], L: [string, Doc][] = [], shared = 0) => quranMetrics(facts(E, L), shared);

describe('what is shown', () => {
  test('days of reading: two phones in one month add up, and count once', () => {
    const L = [doc('read', readKey(T, 'a'), readBit(T) | readBit(T - 1)), doc('read', readKey(T, 'b'), readBit(T))];
    expect([...readDays(new Map(L))].sort()).toEqual([T - 1, T]);
    const j = quranJourney(facts([], L), []);
    expect([j.read, j.days, j.hifz, j.memo]).toEqual([2, 2, false, 0]);
    expect(j.week.marks.filter((m) => m === 'done')).toHaveLength(2);
  });
  test('reading is not memorizing, and a day with both is one day', () => {
    const j = quranJourney(facts([ev(T), ev(T, { kind: 'test' }), ev(T - 20, { kind: 'new', ks: undefined, nw: [[0, 6]] })], [doc('read', readKey(T, 'a'), readBit(T))]), EVERY);
    expect([j.memo, j.revs, j.tests, j.read, j.days]).toEqual([1, 1, 1, 1, 2]);
    expect(j.share).toBeCloseTo(1 / 604, 5);
  });
  test('a day of rest is rest, and is not missed', () => {
    const rest = weekday(T - 1);
    const L = [doc('week', String(T - 40), EVERY.filter((d) => d !== rest))];
    const j = quranJourney(facts([ev(T - 4), ev(T - 3)], L), []);
    // Saturday and Sunday done, Monday passed, Tuesday rest, today and after open.
    expect(j.week).toMatchObject({ marks: ['done', 'done', 'none', 'rest', 'open', 'open', 'open'], met: 2, due: 6 });
  });
  test('days before the plan was made were never asked for', () => {
    const j = quranJourney(facts([ev(T)], [doc('week', String(T), EVERY)]), EVERY);
    expect(j.week).toMatchObject({ marks: ['none', 'none', 'none', 'none', 'done', 'open', 'open'], met: 1, due: 3 });
  });
  test('a deleted session counts nowhere', () => {
    expect(quranJourney(facts([ev(T, { deleted: true })]), EVERY)).toMatchObject({ revs: 0, days: 0, hifz: false });
  });
});

describe('achievements', () => {
  test('nothing at first; the first session of memorization, not of review', () => {
    expect(Object.values(metrics([])).every((v) => v === 0)).toBe(true);
    expect(metrics([ev(T)]).quran_first).toBe(0);
    expect(metrics([ev(T, { kind: 'new', nw: [[0, 2]] })]).quran_first).toBe(1);
  });
  test('a juz: whole, and memorized here in some part; marking it as known before is not enough', () => {
    const [a, b] = juzSeg(30);
    expect(metrics([ev(T, { kind: 'prior', nw: [[a, b]] })]).quran_juz).toBe(0);
    expect(metrics([ev(T, { kind: 'new', nw: [[a, b - 1]] })]).quran_juz).toBe(0);
    expect(metrics([ev(T - 1, { kind: 'prior', nw: [[a, b - 5]] }), ev(T, { kind: 'new', nw: [[b - 4, b]] })]).quran_juz).toBe(1);
  });
  test('the plan kept for a week: its days alone, and only since it was noted', () => {
    const H = [{ d: T - 10, L: [6, 1, 3] }]; // Sat, Mon, Wed
    const met = (L: number[]) => planKept(L.map((d) => ev(d)), H, T).week;
    expect(met([T - 4, T - 2, T])).toBe(false); // five days so far
    expect(met([T - 9, T - 7, T - 4, T - 2])).toBe(true); // Mon, Wed, Sat, Mon
    expect(met([T - 9, T - 4, T - 2, T])).toBe(false); // a Wednesday missed
    expect(planKept([ev(T - 9), ev(T - 7), ev(T - 4)], [], T).week).toBe(false);
  });
  test('for a month: four days of five are enough', () => {
    const H = [{ d: T - 29, L: EVERY }];
    const days = Array.from({ length: 30 }, (_, i) => T - 29 + i);
    expect(planKept(days.filter((_, i) => i % 5 !== 4).map((d) => ev(d)), H, T).month).toBe(true);
    expect(planKept(days.filter((_, i) => i % 3 !== 2).map((d) => ev(d)), H, T).month).toBe(false);
    expect(planKept(days.slice(5).map((d) => ev(d)), [{ d: T - 24, L: EVERY }], T).month).toBe(false); // not thirty yet
  });
  test('a comprehensive exam: the whole Quran, and to its end', () => {
    const exam = (t: string, q: number) => ev(T, { kind: 'quiz', ks: undefined, exam: { v: 1, m: 'ready', t, n: 2, q: Array.from({ length: q }, () => [0, 5, 6, 0, 0, 0, 1, 2]) } as never });
    expect(metrics([exam('all1', 2)]).quran_exam).toBe(1);
    expect(metrics([exam('all1', 1)]).quran_exam).toBe(0);
    expect(metrics([exam('juz30', 2)]).quran_exam).toBe(0);
  });
  test('better at similar ayat: later against first, with enough answers', () => {
    const quiz = (day: number, right: number) => ev(day, { kind: 'quiz', ks: undefined, quiz: Array.from({ length: 15 }, (_, i) => ({ a: 1, b: 2, ty: 'cpl' as const, ok: i < right })) });
    expect(similarBetter([quiz(T - 5, 8)])).toBe(false);
    expect(similarBetter([quiz(T - 5, 8), quiz(T, 10)])).toBe(false);
    expect(similarBetter([quiz(T, 11), quiz(T - 5, 8)])).toBe(true);
  });
  test('a shared goal, and the history in its order', () => {
    expect(metrics([], [], 1).quran_shared).toBe(1);
    expect(weekHistory(new Map([doc('week', '900', [1]), doc('week', '80', [2])])).map((x) => x.d)).toEqual([80, 900]);
  });
});
