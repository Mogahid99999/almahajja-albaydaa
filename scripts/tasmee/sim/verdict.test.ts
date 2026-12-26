/**
 * What a logged take would be told by today's rules, without the readout: memorization and the
 * over-long stop.  TASMEE_REPS=<folder of repNN.json> TASMEE_IDS=127,128 TASMEE_SIM_OUT=<out.txt>
 */
import * as fs from 'fs';
import * as path from 'path';

import { explainTajweed } from '@/tasmee/explain';
import { mergeVerdict, planSegments } from '@/tasmee/judge';
import { Follower, startLive, step } from '@/tasmee/live';
import { Opening } from '@/tasmee/opening';

const REPS = process.env.TASMEE_REPS ?? '';
const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';

(REPS ? test : test.skip)('verdict', () => {
  const lines: string[] = [];
  for (const id of (process.env.TASMEE_IDS ?? '').split(',')) {
    const b = JSON.parse(fs.readFileSync(path.join(REPS, `rep${id}.json`), 'utf8'));
    const ws = b.forms.map((forms: number[][]) => ({ forms, ayah: 0, madd: [] }));
    const f = new Follower(ws);
    const o = new Opening<{ id: number; firstMs: number; lastMs: number }>(ws);
    let live = startLive(ws.length);
    let raw: { id: number; firstMs: number; lastMs: number }[] = [];
    const buzz: number[] = [];
    const said = () => raw.filter((t) => !b.skip.includes(t.id));
    for (const l of b.log) {
      if (!('chunk' in l)) continue;
      raw = raw.slice(0, l.from).concat(l.tokens.map((t: number[]) => ({ id: t[0], firstMs: t[1], lastMs: t[2] })));
      const tok = o.pass(said(), l.endMs + 400);
      const ms = tok.map((t) => t.firstMs);
      const s = step(live, f.feed(tok.map((t) => t.id), { ms, floor: live.floor, next: live.next }), ms, b.mode, l.endMs + 400);
      live = s.state;
      if (s.buzz !== null) buzz.push(s.buzz);
    }
    const tok = o.pass(said(), 1e9, true);
    const heard = tok.map((t) => t.id);
    const r = f.feed(heard);
    const plan = planSegments(ws, r, tok);
    const v = mergeVerdict(ws, r, plan, { wordTaus: {}, segments: plan.segments.map(() => ({ sites: [], tajweed: {} })) } as never, { experimental: false, heard, times: tok });
    const w = (k: number) => ws[k].forms[0].map((u: number) => N[u]).join('');
    lines.push(`${id}: read ${live.next}, stops ${buzz.map(w)}, notes ${v.tajweed.flatMap((t, k) => t.map((x) => `${w(k)}: ${explainTajweed(x, String)}`)).join(' | ') || '-'}`);
  }
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', lines.join('\n'));
  expect(lines.length).toBeGreaterThan(0);
});
