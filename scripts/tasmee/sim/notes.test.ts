/**
 * The pronunciation notes, measured with the app's own rule on saved takes: the owner's (his
 * deliberate mistakes are known: labels.json) and, for false notes, everything else in them.
 *
 *   TASMEE_NOTES=<folder with takes_all, labels.json, notes_out.json> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/notes.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { mergeVerdict, planSegments } from '@/tasmee/judge';

const DIR = process.env.TASMEE_NOTES ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';

(DIR ? test : test.skip)('notes on the saved takes', () => {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const labels = read('labels.json').ids as Record<string, { w: number; what: string }[]>;
  const judged = read('notes_out.json');
  const lines: string[] = [];
  for (const both of [false, true]) {
    let hit = 0, miss = 0, other = 0;
    const missed: string[] = [], others: string[] = [];
    for (const id of Object.keys(judged)) {
      const x = read(`takes_all/${id}.json`);
      if (!labels[id]) continue;
      const toks = x.tokens.filter((t: { id: number }) => t.id > 1) as { id: number; firstMs: number; lastMs: number }[];
      const heard = toks.map((t) => t.id);
      // The oldest takes were saved before a word's onset was part of the plan.
      const plan = { ...x.plan, onset: x.plan.onset ?? planSegments(x.words, x.follow, toks).onset };
      const v = mergeVerdict(x.words, x.follow, plan, judged[id], { experimental: false, ...(both ? { heard, times: toks } : null) });
      const known = new Map((labels[id] ?? []).map((l) => [l.w, l.what]));
      v.marks.forEach((m, k) => {
        const flagged = m === 'wrong' || m === 'slip' || m === 'tajweed' || m === 'skipped';
        if (known.has(k)) { if (flagged) hit++; else { miss++; missed.push(known.get(k)!); } }
        else if (flagged) { other++; others.push(`${x.words[k].t}(${m})`); }
      });
    }
    lines.push(`${both ? 'both hearings' : 'readout alone'}: found ${hit}/${hit + miss} · other notes ${other}\n   missed ${missed.join('، ')}\n   others ${others.join('، ')}`);
  }
  if (OUT) fs.writeFileSync(OUT, lines.join('\n'));
  expect(lines).toHaveLength(2);
});
