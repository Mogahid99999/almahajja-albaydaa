/** @jest-environment node */
/**
 * Every kind of question over the whole Quran: one right answer out of three,
 * judged from the text itself by rules written again here, not by the code
 * that made the question.
 */
import { readFileSync } from 'node:fs';

import { PAIRS } from '../../data/similar';
import { READY, readyName, readyQuestions } from '../../data/exams';
import vowels from '../../data/vowels.json';
import { bareOf, bareAyah } from '../bare';
import {
  around, ayahAt, buildExam, fourWords, goingOnEnd, keyOf, levelAt, openingEnd, reshuffle, tailStart, TYPES, typeOf, wordAt,
  type ExamAsk, type ExamType, type Question,
} from '../exam';
import { AYAH_COUNT, suraOf, suraStart } from '../quran';
import { size, type Segs } from '../segs';
import { examEvent, examsOf, leftOf, markOf, mistakesOf, ofRow, similarResults, timeUp, toRow, type LiveExam } from '../../model/exam';
import { newFaces, reviewFaces } from '../metrics';
import type { HifzEvent } from '../events';

const text = readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
const data = { pairs: PAIRS, vowels: vowels.forms };
const ALL: Segs = [[0, AYAH_COUNT - 1]];
/** Always the same «random» numbers. */
const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ask = (x: Partial<ExamAsk>) => buildExam({ text, data, scope: ALL, types: TYPES, level: 'grow', n: 10, random: seeded(7), ...x });

/** Consonants only, written again here on purpose. */
const letters = (w: string) => w.replace(/[ٰۥۦـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[^ء-غف-ي]/g, '');
const say = (g: number, from = 0, to = Infinity) => text[g].split(' ').slice(from, to + 1).map(letters).filter(Boolean).join(' ');
const ayat = text.map((_, g) => say(g));
const quran = ayat.map((t) => ` ${t} `).join('\n');
const times = (phrase: string) => quran.split(phrase).length - 1;
const sameStart = (a: string, b: string) => `${a} `.startsWith(`${b} `) || `${b} `.startsWith(`${a} `);

/** Throws with the question when anything is wrong with it. */
function judge(q: Question): void {
  const name = JSON.stringify(q);
  const ok = (t: boolean, what: string) => {
    if (!t) throw new Error(`${what}: ${name}`);
  };
  if (q.k === 'mtd') return ok(q.y >= 1 && q.y <= 5 && q.o.length === 0, 'touching');
  ok(q.o.length === 3 && new Set(q.o).size === 3 && q.a >= 0 && q.a < 3, 'three choices, one right');
  const right = q.o[q.a];
  const wrong = q.o.filter((_, i) => i !== q.a);
  const words = (L: string[]) => ok(L.every((x, i) => !!x && L.every((y, j) => i === j || !sameStart(x, y))), 'choices told apart');
  if (q.k === 'next') {
    ok(right === q.g + 1 && suraOf(right) === suraOf(q.g), 'it follows');
    ok(suraOf(q.g - q.x) === suraOf(q.g), 'shown from one sura');
    const shown = [...Array.from({ length: q.x }, (_, i) => ` ${say(q.g - q.x + i)} `), ` ${say(q.g, q.x ? 0 : tailStart(text, q.g))} `].join('\n');
    ok(times(shown) === 1, 'what is shown is found once');
    words(q.o.map((g) => say(g, 0, openingEnd(text, g))));
  } else if (q.k === 'cpl' || q.k === 'mtc') {
    const w = q.y;
    ok(right === q.g * 512 + w, 'goes on from where it stopped');
    for (const n of q.o) ok(wordAt(n) < text[ayahAt(n)].split(' ').length, 'a real place');
    words(q.o.map((n) => say(ayahAt(n), wordAt(n), q.k === 'cpl' ? goingOnEnd(text, n) : fourWords(text, n))));
    // The ayah is named for similar ones; otherwise its words must be enough.
    if (q.k === 'cpl') ok(q.o.every((n) => text[ayahAt(n)].split(' ')[wordAt(n)][1] !== '\u0651'), 'nothing left of the word before');
    if (q.k === 'cpl') ok(times(` ${say(q.g, q.x, w - 1)} `) === 1, 'what is shown is found once');
    else ok(say(q.g, 0, w - 1) === say(q.x, 0, w - 1) && q.o.includes(q.x * 512 + w), 'both begin alike');
  } else if (q.k === 'sura') {
    ok(right === suraOf(q.g) && suraOf(q.g + q.x - 1) === right, 'its sura');
    const shown = Array.from({ length: q.x }, (_, i) => ` ${say(q.g + i)} `).join('\n');
    ok(times(shown) === 1, 'found once');
  } else if (q.k === 'mts') {
    ok(right === suraOf(q.g) && wrong.includes(suraOf(q.x)), 'its sura, beside the other');
    for (const s of wrong)
      for (let g = suraStart(s); g < suraStart(s + 1); g++)
        if (ayat[g] !== ayat[q.g]) ok(!` ${ayat[g]} `.includes(` ${ayat[q.g]} `), 'nor inside a longer ayah of another choice');
        else ok(q.y === 1 && (g === suraStart(s) || ayat[g - 1] !== ayat[q.g - 1]), 'not in another choice');
  } else if (q.k === 'ord') ok(right === q.g + q.x && Math.abs(q.x) === 1 && right >= 0 && right < 114 && !q.o.includes(q.g), 'beside it');
  else {
    const W = q.o.map((n) => text[ayahAt(n)].split(' ')[wordAt(n)]);
    ok(right === q.g * 512 + q.x, 'the word itself');
    ok(new Set(W.map(letters)).size === 1 && new Set(W).size === 3, 'the same letters, other vowels');
    ok(W.every((w) => !/[ۖ-۞۩]/.test(w)), 'no sign of stopping on it');
    const [a, z] = around(text, q.g, q.x);
    ok(a <= q.x && q.x <= z, 'in its context');
  }
}

test('the text without vowels is the same as the text', () => {
  const b = bareOf(text);
  expect(b.start).toHaveLength(6236);
  ayat.forEach((t, g) => bareAyah(b, g) === t || expect([g, bareAyah(b, g)]).toEqual([g, t]));
});

test.each(TYPES)('%s: every question from every juz and level is right', (ty) => {
  const seen = new Set<number>();
  let n = 0;
  for (const level of [1, 2, 3] as const)
    for (let a = 0; a < AYAH_COUNT; a += 104) {
      const L = ask({ scope: [[a, Math.min(AYAH_COUNT - 1, a + 103)]], types: [ty as ExamType], level, n: 20, random: seeded(a + level), touch: ty === 'mt' });
      for (const q of L) {
        judge(q);
        expect(typeOf(q.k)).toBe(ty);
        if (q.k !== 'ord') expect(q.g >= a && q.g <= a + 103).toBe(true);
        seen.add(q.k === 'ord' ? q.g : suraOf(q.g));
        n++;
      }
      expect(new Set(L.map(keyOf)).size).toBe(L.length);
    }
  // All over the Quran, not from a small store.
  expect(seen.size).toBeGreaterThan(ty === 'mt' ? 80 : 105);
  expect(n).toBeGreaterThan(ty === 'ord' ? 400 : 1500);
}, 240_000);

test('a whole exam: the number asked for, every type, growing harder, another one each time', () => {
  for (const n of [5, 10, 20, 30, 50]) {
    const L = ask({ n, random: seeded(n) });
    L.forEach(judge);
    expect(L).toHaveLength(n);
    const by = TYPES.map((t) => L.filter((q) => typeOf(q.k) === t).length);
    if (n >= 10) expect(Math.min(...by)).toBeGreaterThan(0);
    expect(Math.max(...by) - Math.min(...by)).toBeLessThanOrEqual(2);
  }
  expect(Array.from({ length: 10 }, (_, i) => levelAt('grow', i, 10))).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3]);
  const [one, two] = [1, 2].map((s) => new Set(ask({ n: 30, random: seeded(s) }).map(keyOf)));
  expect([...one].filter((k) => two.has(k)).length).toBeLessThan(3);
}, 60_000);

test('the right answer is not always in one place', () => {
  const at = [0, 0, 0];
  for (const q of ask({ n: 50, random: seeded(3) })) at[q.a]++;
  expect(Math.min(...at)).toBeGreaterThan(8);
});

test('a small scope gives what it has, and no more', () => {
  const ikhlas: Segs = [[suraStart(111), suraStart(112) - 1]];
  const L = ask({ scope: ikhlas, n: 50 });
  L.forEach(judge);
  expect(L.length).toBeGreaterThan(2);
  expect(L.length).toBeLessThan(12);
  expect(ask({ scope: [] })).toEqual([]);
  // Several ranges at once, and nothing from between them.
  const scope: Segs = [[0, 6], [suraStart(66), suraStart(67) - 1], [suraStart(111), AYAH_COUNT - 1]];
  const many = ask({ scope, n: 30, types: ['next', 'cpl', 'sura', 'vow'] });
  expect(many.length).toBeGreaterThan(15);
  for (const q of many) expect(scope.some(([a, b]) => q.g >= a && q.g <= b)).toBe(true);
  expect(size(scope)).toBeGreaterThan(40);
});

test('what was asked lately is left for later; what went wrong comes first', () => {
  const scope: Segs = [[suraStart(17), suraStart(18) - 1]];
  const was = ask({ scope, n: 20, random: seeded(1) });
  const again = ask({ scope, n: 20, random: seeded(2), recent: new Set(was.map(keyOf)) });
  const before = new Set(was.map(keyOf));
  expect(again.filter((q) => before.has(keyOf(q))).length).toBeLessThanOrEqual(4);
  const first = [2200, 2210, 2230];
  const L = ask({ scope, n: 10, first });
  for (const g of first) expect(L.some((q) => q.g === g || (q.k.startsWith('mt') && q.x === g))).toBe(true);
});

test('turned over, it is the same question', () => {
  for (const q of ask({ n: 50 })) {
    const r = reshuffle(q, seeded(q.g));
    expect([r.o[r.a], [...r.o].sort()]).toEqual([q.o[q.a], [...q.o].sort()]);
  }
});

test('fast enough: fifty questions from the whole Quran', () => {
  ask({ n: 1 });
  const t = performance.now();
  ask({ n: 50 });
  expect(performance.now() - t).toBeLessThan(1500);
});

test('the ready-made exams: every question right, none twice in one, each named', () => {
  expect(READY.length).toBeGreaterThan(50);
  expect(new Set(READY.map((x) => x.id)).size).toBe(READY.length);
  expect(new Set(READY.map(readyName)).size).toBe(READY.length);
  for (const x of READY) {
    const L = readyQuestions(x);
    expect(L).toHaveLength(x.q.length);
    L.forEach(judge);
    expect(new Set(L.map(keyOf)).size).toBe(L.length);
  }
});

const event = (i: number, q: number[][], over: Partial<HifzEvent> = {}): HifzEvent => ({ id: `0${i}`, day: 100 + i, kind: 'quiz', exam: { v: 1, m: 'new', n: q.length, q }, edited_at: i, ...over });
test('kept as numbers: read back the same, and the longest exam fits what the server takes', () => {
  const L = ask({ n: 50 });
  for (const q of L) expect(ofRow(toRow(q, 2))).toMatchObject({ q, picked: 2, ok: q.a === 2 });
  expect(ofRow([99, 1, 2])).toBeNull();
  const touched = { k: 'mtd' as const, g: 5, x: 9, y: 2, o: [], a: 0 };
  expect(ofRow(toRow(touched, 0, [3, 4]))).toEqual({ q: touched, picked: 0, ok: false, words: [3, 4] });
  const e = examEvent({ id: 'x', m: 'new', L, done: L.map((q) => toRow(q, 1)), dur: 3.4, lim: 30, at: 0 }, 5, 1_800_000)!;
  expect(JSON.stringify(e.exam).length).toBeLessThan(6000);
  expect(examEvent({ id: 'x', m: 'new', L, done: [], dur: 0 }, 5, 0)).toBeNull();
});
test('the time: goes on from when it began, never back, stops at the last answer, and is no part of the mark', () => {
  const L = ask({ n: 4, types: ['cpl'] });
  const at = 1_000_000;
  const x: LiveExam = { id: 'x', m: 'new', L, done: [], dur: 0, lim: 5, at };
  expect([0, 100, 299, 300, 9000].map((s) => leftOf(x, at + s * 1000))).toEqual([300, 200, 1, 0, 0]);
  expect([299, 300].map((s) => timeUp(x, at + s * 1000))).toEqual([false, true]);
  // The phone's clock set back after 100 seconds were counted.
  expect(leftOf({ ...x, dur: 100 }, at - 5000)).toBe(200);
  expect(leftOf({ ...x, lim: undefined, at: undefined }, at)).toBeNull();
  const done = [toRow(L[0], L[0].a), toRow(L[1], (L[1].a + 1) % 3), toRow(L[2], -1)];
  const out = examEvent({ ...x, done }, 5, at + 400_000)!;
  expect([out.dur, out.exam!.lim, out.exam!.out, out.exam!.n]).toEqual([300, 5, true, 4]);
  expect(markOf(out.exam!)).toEqual({ n: 4, ok: 1, bad: 1, idk: 1, none: 1 });
  // Nothing answered in the time is still an exam that ended.
  expect(markOf(examEvent(x, 5, at + 400_000)!.exam!)).toEqual({ n: 4, ok: 0, bad: 0, idk: 0, none: 4 });
  // Left before the end: out of what was answered.
  const left = examEvent({ ...x, done }, 5, at + 60_000)!;
  expect([left.dur, left.exam!.out, markOf(left.exam!).n, markOf(left.exam!).none]).toEqual([60, undefined, 3, 1]);
  // Finished: the clock has stopped, and fast or slow the mark is the same.
  const all = [...done, toRow(L[3], L[3].a)];
  const [fast, slow] = [20, 290].map((dur) => examEvent({ ...x, done: all, dur }, 5, at + 9e6)!);
  expect([fast.dur, slow.dur, fast.exam!.out]).toEqual([20, 290, undefined]);
  expect(markOf(fast.exam!)).toEqual(markOf(slow.exam!));
});
test('a mistake stays until it is put right: once, or twice in a row when repeated', () => {
  const [q] = ask({ n: 1, types: ['cpl'] });
  const row = (ok: boolean) => toRow(q, ok ? q.a : (q.a + 1) % 3);
  const open = (oks: boolean[]) => mistakesOf(examsOf(oks.map((ok, i) => event(i, [row(ok)])))).length;
  expect([[true], [false], [false, true], [false, false, true], [false, false, true, true], [false, true, false, true]].map(open)).toEqual([0, 1, 0, 1, 0, 1]);
  expect(mistakesOf(examsOf([event(1, [row(false)], { deleted: true })]))).toEqual([]);
});
test('similar ayat asked about in any exam count together with those recorded before', () => {
  const [a, b] = PAIRS[0];
  const L = [event(1, [], { exam: undefined, quiz: [{ a, b, ty: 'dif', ok: false }] }), event(2, [toRow({ k: 'mtd', g: b, x: a, y: 1, o: [], a: 0 }, 0, [1])])];
  expect(similarResults(L).get(`${a}-${b}`)).toMatchObject({ n: 2, wrong: 2, wrongType: 'dif' });
});
test('an exam adds nothing to what was memorized or reviewed', () => {
  const E = [event(1, ask({ n: 5 }).map((q) => toRow(q, q.a)))];
  expect([newFaces(E, 0, 1e5), reviewFaces(E, 0, 1e5)]).toEqual([0, 0]);
});
