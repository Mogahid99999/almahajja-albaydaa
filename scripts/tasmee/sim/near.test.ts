/**
 * How often another word said in its place would pass as a rough repeat (`near`), over the words
 * of a tester's take:  TASMEE_REPLAY=<report.json> TASMEE_SIM_OUT=<out.txt>
 */
import * as fs from 'fs';

import { near } from '@/tasmee/live';

const REP = process.env.TASMEE_REPLAY ?? '';
(REP ? test : test.skip)('another word as a rough repeat', () => {
  const { forms } = JSON.parse(fs.readFileSync(REP, 'utf8')) as { forms: number[][][] };
  const seen = [...new Map(forms.map((f) => [f[0].join(), f])).values()];
  const cons = (f: number[]) => f.filter((t) => t < 31).length;
  const out = { short: [0, 0], long: [0, 0] };
  for (const f of seen)
    for (const g of seen) {
      if (f === g) continue;
      const o = cons(f[0]) <= 2 ? out.short : out.long;
      o[1]++;
      if (near(f, g[0])) o[0]++;
    }
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', JSON.stringify(out));
  expect(seen.length).toBeGreaterThan(0);
});
