/**
 * Printed lines whose pieces do not match the approved text one to one. A
 * session hides and reveals them whole (lookOf in src/hifz/wordMask.ts; found at
 * run time by the count, so no table is shipped). This prints them for review.
 *
 *   node scripts/hifz/list-line-exceptions.mjs <glyphs.json or .gz of the pack>
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const raw = fs.readFileSync(process.argv[2]);
const { pages } = JSON.parse((raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw).toString('utf8'));
const require = createRequire(import.meta.url);
const ts = require('typescript');
const file = path.join(root, 'src/mushaf/quran.ts');
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true } }).outputText;
const m = { exports: {} };
new Function('module', 'exports', 'require', js)(m, m.exports, createRequire(file));
const { pageLines, suraOfAyah, suraName, ayahNumber } = m.exports;
let lines = 0;
let bad = 0;
for (let p = 1; p <= 604; p++)
  pageLines(p).forEach((l, i) => {
    if (l.t !== 'x') return;
    lines++;
    const want = l.tokens.reduce((n, t) => n + (t.k === 'n' ? 1 : t.to - t.from + 1), 0);
    const have = pages[p - 1][i].split(' ').length;
    if (want === have) return;
    bad++;
    const w = l.tokens.find((t) => t.k === 'w');
    console.log(`page ${p} line ${i + 1}: text ${want}, print ${have} — ${suraName(suraOfAyah(w.g))} ${ayahNumber(w.g)}`);
  });
console.log(`${bad} of ${lines} lines`);
