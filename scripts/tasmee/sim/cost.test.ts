/** What following costs per result, on a logged take:  TASMEE_REPLAY=<report.json> TASMEE_SIM_OUT=<out.txt> */
import * as fs from 'fs';

import { Follower, startLive, step } from '@/tasmee/live';

const REP = process.env.TASMEE_REPLAY ?? '';
(REP ? test : test.skip)('cost', () => {
  const rep = JSON.parse(fs.readFileSync(REP, 'utf8'));
  const ws = rep.forms.map((forms: number[][]) => ({ ayah: 0, forms }));
  const f = new Follower(ws);
  let live = startLive(ws.length);
  let tok: number[][] = [];
  const t: number[] = [];
  for (const l of rep.log) {
    if (!('chunk' in l)) continue;
    tok = tok.slice(0, l.from).concat(l.tokens);
    const said = tok.filter((x) => !rep.skip.includes(x[0]));
    const ms = said.map((x) => x[1]);
    const t0 = performance.now();
    live = step(live, f.feed(said.map((x) => x[0]), { ms, floor: live.floor, next: live.next }), ms, rep.mode, l.endMs + 400).state;
    t.push(performance.now() - t0);
  }
  const s = [...t].sort((a, b) => a - b);
  const at = (p: number) => s[Math.floor((s.length - 1) * p)].toFixed(1);
  const parts = [0, 1, 2, 3].map((q) => { const p = t.slice((q * t.length) >> 2, ((q + 1) * t.length) >> 2).sort((a, b) => a - b); return p[p.length >> 1].toFixed(1); });
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', `mid ${at(0.5)} p95 ${at(0.95)} most ${at(1)} ms · by quarter of the take ${parts.join(' ')}\n`);
  expect(t.length).toBeGreaterThan(0);
});
