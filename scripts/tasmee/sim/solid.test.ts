/**
 * The «heard as itself» rule, measured on real recitation (six reciters, al-Fatiha and
 * al-Baqarah 1–37): how often a word a reciter read well would not count while reciting (a
 * false stop), and how often another word said in a word's place would count (a missed mistake).
 *
 *   TASMEE_SIM_DATA=<folder of res files> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/solid.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { follow, type FollowWord } from '@/tasmee/follow';

const DATA = process.env.TASMEE_SIM_DATA ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';
const SKIP = new Set([0, 1]);
type Res = { reciter: string; surah: number; ayah: number; tokens: { id: number }[]; reference: { units: number[]; forms: { units: number[] }[] }[] };
const clean = (u: number[]) => u.filter((x) => !SKIP.has(x));
const wordsOf = (r: Res): FollowWord[] =>
  r.reference.map((x) => {
    const forms = [clean(x.units)];
    const seen = new Set([forms[0].join(',')]);
    for (const f of x.forms) { const u = clean(f.units); if (!seen.has(u.join(','))) { seen.add(u.join(',')); forms.push(u); } }
    return { forms };
  });

(DATA ? test : test.skip)('the rule on real recitation', () => {
  const all = fs.readdirSync(DATA).filter((x) => /^[a-z]+_\d{6}\.json$/.test(x)).sort().map((x) => JSON.parse(fs.readFileSync(path.join(DATA, x), 'utf8')) as Res);
  let read = 0, notSolid = 0;
  const cut: { ws: FollowWord[]; toks: number[][] }[] = [];
  for (const r of all) {
    const ws = wordsOf(r);
    const heard = r.tokens.map((t) => t.id).filter((x) => !SKIP.has(x));
    const f = follow(ws, heard);
    const toks: number[][] = [];
    ws.forEach((_, k) => {
      const [a, b] = f.span[k];
      toks.push(a < 0 ? [] : heard.slice(a, b + 1));
      if (f.marks[k] === 'ok' || f.marks[k] === 'slip') { read++; if (!f.solid[k]) notSolid++; }
    });
    cut.push({ ws, toks });
  }
  // Another word in a word's place: every word of the ayah read, but word k replaced by a word of the next passage.
  let swaps = 0, oldPass = 0, newPass = 0, alike = 0, alikeOld = 0, alikeNew = 0;
  cut.forEach((c, ci) => {
    const o = cut[(ci + 5) % cut.length];
    for (let k = 1; k < c.ws.length - 1; k += 2) {
      const other = o.toks[k % o.toks.length];
      const own = c.ws[k].forms[0];
      if (other.length < 3 || c.toks.some((t) => !t.length) || other.join(',') === c.toks[k].join(',')) continue;
      const heard = [...c.toks.slice(0, k).flat(), ...other];
      const f = follow(c.ws, heard);
      const ok = f.marks[k] === 'ok' || f.marks[k] === 'slip';
      // Words of the same measure: same length, same first and last sound.
      const same = Math.abs(other.length - own.length) <= 1 && other[0] === own[0] && other[other.length - 1] === own[own.length - 1];
      swaps++; if (ok) oldPass++; if (ok && f.solid[k]) newPass++;
      if (same) { alike++; if (ok) alikeOld++; if (ok && f.solid[k]) alikeNew++; }
    }
  });
  const pc = (a: number, b: number) => `${a}/${b} = ${b ? ((100 * a) / b).toFixed(1) : 0}%`;
  const lines = [
    `reciters' words read: not counted by the new rule (false stops): ${pc(notSolid, read)}`,
    `another word in its place, counted as read: before ${pc(oldPass, swaps)} · now ${pc(newPass, swaps)}`,
    `…of the same measure: before ${pc(alikeOld, alike)} · now ${pc(alikeNew, alike)}`,
  ];
  if (OUT) fs.writeFileSync(OUT, lines.join('\n'));
  expect(read).toBeGreaterThan(1000);
}, 600_000);
