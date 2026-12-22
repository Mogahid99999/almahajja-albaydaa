/**
 * src/hifz/data/vowels.json: words of the Quran written with the same letters
 * and at least three different vocalizations, one real place for each.
 *   npx tsx scripts/hifz/build-vowels.mjs
 * Only numbers are written (ayah × 512 + word), no text.
 */
import { readFileSync, writeFileSync } from 'node:fs';

import { distinct, isClean, skeleton, vowelKey } from '../../src/hifz/engine/vowels.ts';

const text = readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
const all = new Map();
text.forEach((t, g) =>
  t.split(' ').forEach((w, i) => {
    if (!isClean(w)) return;
    const k = skeleton(w);
    if (k.length < 2) return;
    const forms = all.get(k) ?? new Map();
    all.set(k, forms);
    if (!forms.has(vowelKey(w))) forms.set(vowelKey(w), { w, at: g * 512 + i });
  }),
);
const out = [];
for (const forms of all.values()) {
  const L = [...forms.values()];
  // At least one of them has two others it is told apart from.
  if (L.some((x) => L.filter((y) => distinct(x.w, y.w)).length >= 2)) out.push(L.map((x) => x.at));
}
writeFileSync('src/hifz/data/vowels.json', `${JSON.stringify({ v: 1, forms: out })}\n`);
console.log(out.length, 'words,', out.flat().length, 'forms');
for (const L of out.slice(0, 12)) console.log(L.map((n) => text[n >> 9].split(' ')[n & 511]).join('  '));
