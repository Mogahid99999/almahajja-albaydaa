/**
 * The dashboard's leniency on logged takes: which stops remain at each degree.
 *   TASMEE_REPS=<folder of repNN.json> TASMEE_IDS=123,129 TASMEE_SIM_OUT=<out.txt>
 */
import * as fs from 'fs';
import * as path from 'path';

import { Follower, startLive, step } from '@/tasmee/live';
import { Opening } from '@/tasmee/opening';

const REPS = process.env.TASMEE_REPS ?? '';
const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
(REPS ? test : test.skip)('leniency', () => {
  const lines: string[] = [];
  for (const id of (process.env.TASMEE_IDS ?? '').split(',')) {
    const b = JSON.parse(fs.readFileSync(path.join(REPS, `rep${id}.json`), 'utf8'));
    const ws = b.forms.map((forms: number[][]) => ({ forms, ayah: 0, madd: [] }));
    for (const lenient of [0, 1, 2] as const) {
      const f = new Follower(ws);
      const o = new Opening<{ id: number; firstMs: number; lastMs: number }>(ws);
      let live = startLive(ws.length);
      let raw: { id: number; firstMs: number; lastMs: number }[] = [];
      for (const l of b.log) {
        if (!('chunk' in l)) continue;
        raw = raw.slice(0, l.from).concat(l.tokens.map((t: number[]) => ({ id: t[0], firstMs: t[1], lastMs: t[2] })));
        const tok = o.pass(raw.filter((t) => !b.skip.includes(t.id)), l.endMs + 400);
        const ms = tok.map((t) => t.firstMs);
        live = step(live, f.feed(tok.map((t) => t.id), { ms, floor: live.floor, next: live.next }), ms, { ...b.mode, lenient }, l.endMs + 400).state;
      }
      lines.push(`${id} lenient ${lenient}: read ${live.next}, stopped at ${[...live.slips].map((k) => `${k}:${ws[k].forms[0].map((u: number) => N[u]).join('')}`).join(' ') || '-'}`);
    }
  }
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', lines.join('\n'));
  expect(lines.length).toBeGreaterThan(0);
});
