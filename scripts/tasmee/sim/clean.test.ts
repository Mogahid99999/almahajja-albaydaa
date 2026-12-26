/**
 * False stops: six reciters reading al-Fatiha and al-Baqarah 1–37 with no mistake, fed to the
 * app's own following code as the phone feeds it (chunks of 320 ms, the real times). Every
 * vibration here is a false one.
 *
 *   TASMEE_SIM_DATA=<folder of res files> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/clean.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { Follower, startLive, step, type LiveMode, type LiveState } from '@/tasmee/live';

const DATA = process.env.TASMEE_SIM_DATA ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';
const SKIP = new Set([0, 1]);
const MODE: LiveMode = { hold: true, again: true, count: true, reveal: false, lenient: Number(process.env.TASMEE_SIM_LENIENT ?? 0) as 0 | 1 | 2 };
type Res = { reciter: string; surah: number; ayah: number; tokens: { id: number; firstMs: number }[]; reference: { units: number[]; forms: { units: number[] }[] }[] };
const clean = (u: number[]) => u.filter((x) => !SKIP.has(x));

(DATA ? test : test.skip)('reciters reading with no mistake', () => {
  const all = fs.readdirSync(DATA).filter((x) => /^[a-z]+_\d{6}\.json$/.test(x)).sort().map((x) => JSON.parse(fs.readFileSync(path.join(DATA, x), 'utf8')) as Res);
  let ayat = 0, words = 0, buzzes = 0, stopped = 0, unread = 0;
  const where: string[] = [];
  for (const r of all) {
    const ws = r.reference.map((x) => {
      const forms = [clean(x.units)];
      const seen = new Set([forms[0].join(',')]);
      for (const f of x.forms) { const u = clean(f.units); if (!seen.has(u.join(','))) { seen.add(u.join(',')); forms.push(u); } }
      return { forms, ayah: r.ayah };
    });
    const toks = r.tokens.filter((t) => !SKIP.has(t.id));
    if (!toks.length) continue;
    const f = new Follower(ws);
    let live: LiveState = startLive(ws.length);
    let n = 0;
    const end = toks[toks.length - 1].firstMs + 1500;
    for (let T = 320; T <= end; T += 320) {
      const h = toks.filter((t) => t.firstMs <= T - 380);
      const ms = h.map((t) => t.firstMs);
      const s = step(live, f.feed(h.map((t) => t.id), { ms, floor: live.floor, next: live.next }), ms, MODE, T + 400);
      live = s.state;
      if (s.buzz !== null) { n++; if (n === 1) where.push(`${r.reciter} ${r.surah}:${r.ayah} w${s.buzz}`); }
    }
    ayat++; words += ws.length; buzzes += n; if (n) stopped++;
    unread += live.words.filter((w) => w === 'hidden' || w === 'slip').length;
  }
  const lines = [`ayat ${ayat}, words ${words}`, `ayat with a false stop: ${stopped} (${((100 * stopped) / ayat).toFixed(1)}%) · vibrations ${buzzes} · words left unread at the end ${unread} (${((100 * unread) / words).toFixed(1)}%)`, where.slice(0, 40).join(' | ')];
  if (OUT) fs.writeFileSync(OUT, lines.join('\n'));
  expect(ayat).toBeGreaterThan(100);
}, 600_000);
