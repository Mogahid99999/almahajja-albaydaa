/**
 * The places that resemble each other, from Waqar144/Quran_Mutashabihat_Data:
 * CC0, hand-picked for huffaz on the work of Qari Idrees al-Asim. It gives ayah
 * numbers only (from 0, like ours). Every pair is checked here against the
 * approved text; one whose wording does not bear it out is left out and printed.
 *
 *   node scripts/hifz/build-similar.mjs [file.json]
 *   UPDATE_SIMILAR=1 npx jest similarFile   (marks those no question can be made from)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = '7b259fc73669701695df1e9902215972255a18ee';
const URL = `https://raw.githubusercontent.com/Waqar144/Quran_Mutashabihat_Data/${COMMIT}/mutashabiha_data.json`;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'src/hifz/data/similar.json');

/** Of the approved prototype's 19, the three this source does not have. */
const FIRST = [[5052, 5374], [5813, 5833], [5829, 5884]];

const text = fs.readFileSync(path.join(root, 'assets/mushaf/hafs-v22.txt'), 'utf8').split(/\r?\n/).slice(0, 6236);
const bare = (w) => w.replace(/[ٰۥۦ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[^ء-ي]|ـ/g, '');
const words = text.map((t) => t.split(' ').map(bare).filter(Boolean));

/** The same word, or one a letter or two away: منهم and منكم, يعلمهم and يعلمكم. */
function alike(a, b) {
  if (a === b) return true;
  const most = Math.min(a.length, b.length) >= 4 ? 2 : Math.min(a.length, b.length) === 3 ? 1 : 0;
  if (Math.abs(a.length - b.length) > most) return false;
  let D = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const d = [i];
    for (let j = 1; j <= b.length; j++) d[j] = Math.min(D[j] + 1, d[j - 1] + 1, D[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    D = d;
  }
  return D[b.length] <= most;
}

/** Longest run of shared words, and shared words in order. */
function shared(a, b) {
  const A = words[a];
  const B = words[b];
  let run = 0;
  let R = new Array(B.length + 1).fill(0);
  let L = new Array(B.length + 1).fill(0);
  for (const w of A) {
    const r = new Array(B.length + 1).fill(0);
    const l = new Array(B.length + 1).fill(0);
    B.forEach((x, j) => {
      const same = alike(w, x);
      r[j + 1] = same ? R[j] + 1 : 0;
      l[j + 1] = same ? L[j] + 1 : Math.max(L[j + 1], l[j]);
      run = Math.max(run, r[j + 1]);
    });
    R = r;
    L = l;
  }
  return { run, part: L[B.length] / Math.min(A.length, B.length) };
}
/** Three words running, or half of the shorter ayah: less than that is chance. */
const holds = (a, b) => {
  const { run, part } = shared(a, b);
  return run >= 3 || part >= 0.5;
};

const src = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : await (await fetch(URL)).json();
const list = (x) => (Array.isArray(x) ? x : [x]);
const keep = new Map();
const left = new Map();
let uneven = 0;
for (const { src: s, muts } of Object.values(src).flat())
  for (const m of muts) {
    const A = list(s.ayah);
    const B = list(m.ayah);
    // Passages of the same length are taken ayah by ayah; of the rest, whichever two bear each other out.
    const both = A.length === B.length ? A.map((a, i) => [a, B[i]]) : (uneven++, A.flatMap((a) => B.map((b) => [a, b])));
    for (const p of both) {
      const [a, b] = p.sort((x, y) => x - y);
      if (a === b) continue;
      if (!(a >= 0 && b < 6236)) throw new Error(`not an ayah: ${a} ${b}`);
      (holds(a, b) ? keep : left).set(`${a}-${b}`, [a, b]);
    }
  }
const fromSource = keep.size;
for (const p of FIRST) keep.set(p.join('-'), p);
const pairs = [...keep.values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
fs.writeFileSync(out, JSON.stringify({ v: 2, source: `Waqar144/Quran_Mutashabihat_Data@${COMMIT.slice(0, 7)} (CC0-1.0)`, pairs, see: [] }) + '\n');
console.log({ pairs: pairs.length, fromSource, leftOut: left.size, uneven });
if (process.env.SHOW) for (const [a, b] of left.values()) console.log(`${a}-${b}\n  ${text[a].slice(0, 90)}\n  ${text[b].slice(0, 90)}`);
