/**
 * src/hifz/data/exams.json, the ready-made exams: numbers only, no text.
 *   npx tsx scripts/hifz/build-exams.ts
 * The same seeds give the same exams. Questions a reviewer turned down go into
 * OUT (the key as printed by keyOf) and others take their place; then raise V.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { buildExam, keyOf, TYPES, type ExamType } from '../../src/hifz/engine/exam';
import { AYAH_COUNT, juzStart, suraStart } from '../../src/hifz/engine/quran';
import { toRow } from '../../src/hifz/model/exam';

const V = 1;
const OUT: string[] = [];
/** Often memorized or recited, and long enough (0-based). */
const SURAS = [1, 2, 11, 17, 18, 19, 23, 24, 30, 31, 35, 47, 48, 49, 54, 55, 56, 66, 67, 72, 74, 75, 77, 78];

const json = (f: string) => JSON.parse(readFileSync(`src/hifz/data/${f}.json`, 'utf8'));
const text = readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, AYAH_COUNT);
const data = { pairs: json('similar').pairs, vowels: json('vowels').forms };
const seeded = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const used = new Set(OUT);
function make(id: string, t: string, i: number, a: number, b: number, n: number, seed: number, types: readonly ExamType[] = TYPES) {
  const L = buildExam({ text, data, scope: [[a, b]], types, level: 'grow', n, random: seeded(seed), recent: used });
  if (L.length < n || L.some((q) => OUT.includes(keyOf(q)))) throw new Error(`${id}: ${L.length} of ${n}`);
  for (const q of L) used.add(keyOf(q));
  return { id, t, i, q: L.map((q) => toRow(q, -1)) };
}
const inside = TYPES.filter((t) => t !== 'ord');
const exams = [
  ...[0, 1, 2, 3, 4].map((i) => make(`all${i + 1}`, 'all', i, 0, AYAH_COUNT - 1, 30, 100 + i)),
  ...Array.from({ length: 30 }, (_, j) => make(`juz${j + 1}`, 'juz', j, juzStart(j), juzStart(j + 1) - 1, 20, 200 + j, j < 25 ? inside : TYPES)),
  ...SURAS.map((s) => make(`sura${s + 1}`, 'sura', s, suraStart(s), suraStart(s + 1) - 1, 10, 300 + s, inside)),
];
writeFileSync('src/hifz/data/exams.json', `${JSON.stringify({ v: V, exams })}\n`);
console.log(exams.length, 'exams,', exams.reduce((n, x) => n + x.q.length, 0), 'questions');
