/**
 * Mistakes that must be caught: a word of the ayah is left out by a reciter otherwise reading
 * well, and the app's own following code must stop there. Short words are counted apart.
 *
 *   TASMEE_SIM_DATA=<folder of res files> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/omit.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { follow } from '@/tasmee/follow';
import { Follower, startLive, step, type LiveMode, type LiveState } from '@/tasmee/live';

const DATA = process.env.TASMEE_SIM_DATA ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';
const SKIP = new Set([0, 1]);
const MODE: LiveMode = { hold: true, again: true, count: true, reveal: false, lenient: Number(process.env.TASMEE_SIM_LENIENT ?? 0) as 0 | 1 | 2 };
type Res = { ayah: number; tokens: { id: number; firstMs: number }[]; reference: { units: number[]; forms: { units: number[] }[] }[] };
const clean = (u: number[]) => u.filter((x) => !SKIP.has(x));

(DATA ? test : test.skip)('a word left out', () => {
  const all = fs.readdirSync(DATA).filter((x) => /^[a-z]+_\d{6}\.json$/.test(x)).sort().map((x) => JSON.parse(fs.readFileSync(path.join(DATA, x), 'utf8')) as Res);
  const n = { short: 0, shortCaught: 0, long: 0, longCaught: 0 };
  for (const r of all) {
    const ws = r.reference.map((x) => {
      const forms = [clean(x.units)];
      const seen = new Set([forms[0].join(',')]);
      for (const f of x.forms) { const u = clean(f.units); if (!seen.has(u.join(','))) { seen.add(u.join(',')); forms.push(u); } }
      return { forms, ayah: r.ayah };
    });
    const toks = r.tokens.filter((t) => !SKIP.has(t.id));
    const whole = follow(ws, toks.map((t) => t.id));
    for (let k = 1; k < ws.length - 2; k += 2) {
      const [a, b] = whole.span[k];
      if (a < 0 || whole.marks[k] !== 'ok') continue;
      const said = [...toks.slice(0, a), ...toks.slice(b + 1)];
      const cut = said.length > a ? said[a].firstMs : 0;
      const f = new Follower(ws);
      let live: LiveState = startLive(ws.length);
      let caught = false;
      // From just before the gap to a few words after it.
      for (let T = Math.max(320, cut - 640); T <= cut + 5000 && !caught; T += 320) {
        const h = said.filter((t) => t.firstMs <= T);
        const ms = h.map((t) => t.firstMs);
        const s = step(live, f.feed(h.map((t) => t.id), { ms, floor: live.floor, next: live.next }), ms, MODE, T + 800);
        live = s.state;
        if (s.buzz !== null) caught = s.buzz === k;
        if (s.buzz !== null) break;
      }
      const short = ws[k].forms[0].filter((u) => u < 31).length <= 2;
      if (short) { n.short++; if (caught) n.shortCaught++; } else { n.long++; if (caught) n.longCaught++; }
    }
  }
  if (OUT) fs.writeFileSync(OUT, `left out and caught: short words ${n.shortCaught}/${n.short} = ${((100 * n.shortCaught) / n.short).toFixed(1)}% · longer ${n.longCaught}/${n.long} = ${((100 * n.longCaught) / n.long).toFixed(1)}%`);
  expect(n.short).toBeGreaterThan(20);
}, 300_000);
