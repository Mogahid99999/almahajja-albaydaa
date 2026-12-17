/** @jest-environment node */
/**
 * The whole file of similar places, every question that can be made from it:
 * one right answer, and that answer read from the ayah itself, not from the
 * code that made the question.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { suraOf, suraStart } from '../../engine/quran';
import { buildQuiz, canAsk, difference, isDifference, isRepeated, pairKey, question, quizResults } from '../../engine/similar';
import { asks, PAIRS } from '../similar';
import file from '../similar.json';

const text = readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
/** Consonants only, written again here on purpose. */
const bare = (w: string) => w.normalize('NFC').replace(/[ٰۥۦ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[^\u0621-\u063A\u0641-\u064A]/g, '');
const ayat = text.map((t) => t.split(' ').map(bare).filter(Boolean).join(' '));
const ayah = (g: number) => ayat[g];

test('the file: two different ayat each, in order, none twice', () => {
  for (const [a, b] of PAIRS) expect(a >= 0 && a < b && b < 6236).toBe(true);
  expect(new Set(PAIRS.map(pairKey)).size).toBe(PAIRS.length);
});

test('every question of every place has one right answer, from the ayah itself', () => {
  const asked = { dif: 0, cpl: 0, sur: 0 };
  for (const pair of PAIRS)
    for (const k of [0, 1] as const)
      for (const ty of ['dif', 'cpl', 'sur'] as const)
        for (const r of [0, 0.3, 0.62, 0.99]) {
          const q = question(text, pair, ty, k, () => r);
          if (!q) continue;
          asked[ty]++;
          const g = pair[k];
          const at = `${pairKey(pair)} ${ty} ${k}`;
          if (q.ty === 'dif') {
            const right = [...difference(text, pair)[k]];
            expect([at, isDifference(text, q, right)]).toEqual([at, true]);
            // What is left of it is inside the other ayah, word after word.
            const left = text[g].split(' ').map(bare).filter((w, i) => w && !right.includes(i));
            let j = 0;
            for (const w of ayah(pair[1 - k]).split(' ')) if (w === left[j]) j++;
            expect([at, j]).toEqual([at, left.length]);
            expect(isDifference(text, q, right.slice(1))).toBe(false);
          } else if (q.ty === 'cpl') {
            const starts = text[g].split(' ').slice(0, q.i).join(' ');
            const fits = q.choices.map((c) => text[g].startsWith(`${starts} ${c}`));
            expect([at, fits.filter(Boolean).length, fits.indexOf(true)]).toEqual([at, 1, q.answer]);
            // The other choice is a real going-on too: of the other ayah.
            expect(text[pair[1 - k]]).toContain(q.choices[1 - q.answer]);
          } else {
            expect(new Set(q.choices).size).toBe(q.choices.length);
            expect([at, q.choices[q.answer]]).toEqual([at, suraOf(g)]);
            // No other sura offered has this ayah — except its twin when the two are the same, told apart by the ayah before.
            const has = q.choices.filter((s) => Array.from({ length: suraStart(s + 1) - suraStart(s) }, (_, i) => ayah(suraStart(s) + i)).includes(ayah(g)));
            if (q.same) {
              expect(has).toContain(suraOf(g));
              expect(has.length).toBe(2);
              const x = suraOf(pair[1 - k]);
              for (let a = suraStart(x) + 1; a < suraStart(x + 1); a++) if (ayah(a) === ayah(g)) expect([at, ayah(a - 1)]).not.toEqual([at, ayah(g - 1)]);
            } else expect([at, has]).toEqual([at, [suraOf(g)]]);
          }
        }
  expect(asked.dif && asked.cpl && asked.sur).toBeTruthy();
}, 120_000);

test('what is offered for a quiz is exactly what a question can be made from', () => {
  const see = PAIRS.filter((p) => !canAsk(text, p)).map(pairKey);
  // After scripts/hifz/build-similar.mjs: run this once with UPDATE_SIMILAR=1.
  if (process.env.UPDATE_SIMILAR) return writeFileSync('src/hifz/data/similar.json', `${JSON.stringify({ ...file, see })}\n`);
  expect(PAIRS.filter((p) => !asks(p)).map(pairKey)).toEqual(see);
}, 120_000);

test('what keeps going wrong comes first, and leaves after two right answers in a row', () => {
  const p = PAIRS.find((x) => question(text, x, 'dif', 0) ?? question(text, x, 'cpl', 0))!;
  const events = (oks: boolean[]) => oks.map((ok, i) => ({ id: `0${i}`, day: 100 + i, kind: 'quiz' as const, edited_at: i, quiz: [{ a: p[0], b: p[1], ty: 'dif' as const, ok }] }));
  const of = (oks: boolean[]) => quizResults(events(oks));
  const key = pairKey(p);
  expect(isRepeated(of([false]).get(key))).toBe(false);
  expect(isRepeated(of([false, false]).get(key))).toBe(true);
  expect(isRepeated(of([false, false, true]).get(key))).toBe(true);
  expect(isRepeated(of([false, false, true, true]).get(key))).toBe(false);
  for (let i = 0; i < 20; i++) expect(pairKey(buildQuiz(text, PAIRS, of([false, false, true]), 10)[0].pair)).toBe(key);
});
