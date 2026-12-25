/**
 * The استعاذة filter on real recitations: how many sounds of the Quran it takes away from six
 * reciters (each ayah as a take), and what it takes from the testers' takes.
 *   TASMEE_SIM_DATA=<res folder> TASMEE_REPS=<folder of repNN.json> TASMEE_SIM_OUT=<out.txt>
 */
import * as fs from 'fs';
import * as path from 'path';

import { Opening } from '@/tasmee/opening';

type T = { id: number; firstMs: number; lastMs: number };
const DIR = process.env.TASMEE_SIM_DATA ?? '';
const REPS = process.env.TASMEE_REPS ?? '';
const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const show = (a: readonly T[]) => a.map((t) => N[t.id]).join('');

(DIR ? test : test.skip)('opening', () => {
  const lines: string[] = [];
  const run = (all: T[], words: { forms: number[][] }[]) => {
    const o = new Opening<T>(words);
    let held = 0;
    for (let n = 4; n < all.length; n += 4) held = Math.max(held, n - o.pass(all.slice(0, n), all[n - 1].lastMs + 400).length);
    const rest = new Set(o.pass(all, 1e9, true));
    return { gone: all.filter((t) => !rest.has(t)), held };
  };
  let takes = 0, touched = 0;
  for (const f of fs.readdirSync(DIR).filter((x) => /_\d{6}\.json$/.test(x))) {
    const x = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
    const { gone } = run(x.tokens.filter((t: T) => t.id > 1), x.reference.map((w: { forms: { units: number[] }[] }) => ({ forms: w.forms.map((v) => v.units) })));
    takes++;
    if (gone.length) { touched++; lines.push(`!! ${f}: ${show(gone)}`); }
  }
  lines.unshift(`reciters: ${takes} ayat, sounds taken away in ${touched}`);
  for (const f of REPS ? fs.readdirSync(REPS).filter((x) => /^rep\d+\.json$/.test(x)) : []) {
    const b = JSON.parse(fs.readFileSync(path.join(REPS, f), 'utf8'));
    if (!b?.log) continue;
    let tok: number[][] = [];
    for (const l of b.log) if ('chunk' in l) tok = tok.slice(0, l.from).concat(l.tokens);
    const { gone } = run(tok.filter((t) => !b.skip.includes(t[0])).map(([id, firstMs, lastMs]) => ({ id, firstMs, lastMs })), (b.forms ?? []).map((forms: number[][]) => ({ forms })));
    if (gone.length) lines.push(`${f} (${b.a}-${b.b}): ${show(gone)}`);
  }
  if (process.env.TASMEE_SIM_OUT) fs.writeFileSync(process.env.TASMEE_SIM_OUT, lines.join('\n'));
  expect(takes).toBeGreaterThan(0);
});
