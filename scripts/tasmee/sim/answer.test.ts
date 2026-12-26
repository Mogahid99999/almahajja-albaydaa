/**
 * After the app has stopped him at a word and said it: which answers let him go on. Every word of six
 * reciters' ayat is left out in turn; the app says it, and he answers with one of the kinds below.
 * What he should pass with, and what he must not, are counted apart.
 *   TASMEE_SIM_DATA=<res folder> TASMEE_SIM_OUT=<out.txt> [TASMEE_OLD=1: beside src/tasmee/liveOld.ts]
 */
import * as fs from 'fs';
import * as path from 'path';

import type { FollowWord } from '@/tasmee/follow';
import * as now from '@/tasmee/live';

const DATA = process.env.TASMEE_SIM_DATA ?? '';
const clean = (u: number[]) => u.filter((x) => x > 1);
type W = FollowWord & { ayah: number };
type Kind = 'whole' | 'first sound lost' | 'only its last part' | 'from the ayah again' | 'on from the next word' | 'another word' | 'another word, twice' | 'the word before it';
const KINDS: Kind[] = ['whole', 'first sound lost', 'only its last part', 'from the ayah again', 'on from the next word', 'another word', 'another word, twice', 'the word before it'];

/** passed: he may go on · again: times the app spoke over or after a good answer · red: it stays a mistake. */
function one(L: typeof now, ws: W[], k: number, kind: Kind): { passed: boolean; again: number; red: boolean } {
  const canon = (i: number) => ws[i].forms[0];
  const heard: number[] = [];
  const ms: number[] = [];
  let t = 0;
  const say = (u: readonly number[]) => u.forEach((x) => { heard.push(x); ms.push((t += 100)); });
  const f = new L.Follower(ws);
  let live = L.startLive(ws.length);
  const mode = { hold: true, again: true, count: true, lenient: 0 as const };
  let again = 0;
  let clock = 0;
  const run = (to: number) => {
    for (clock += 300; clock <= to; clock += 300) {
      const n = ms.filter((x) => x <= clock - 300).length;
      const r = L.step(live, f.feed(heard.slice(0, n), { ms, floor: live.floor, next: live.next }), ms.slice(0, n), mode, clock);
      live = r.state;
      if (r.tried === k) again++;
    }
  };
  const speak = () => { live = L.blame(L.blame(live, [k], clock, mode), [], clock + 1500, mode); clock += 1500; t = clock; };
  for (let i = 0; i < k; i++) say(canon(i));
  run(t + 600);
  if (live.next !== k) return { passed: true, again: -1, red: true };
  speak();
  again = 0;
  t += 500;
  const w = canon(k);
  const other = ws.map((_, i) => i).filter((i) => Math.abs(i - k) > 1 && canon(i).join() !== w.join())[k % 3] ?? -1;
  const lastCons = w.reduce((a, u, i) => (u < 31 ? i : a), 0);
  if (kind === 'whole') say(w);
  if (kind === 'first sound lost') say(w.slice(1));
  if (kind === 'only its last part') say(w.slice(Math.max(1, lastCons - 1)));
  if (kind === 'from the ayah again') for (let i = Math.max(0, k - 12); i <= k; i++) say(canon(i));
  if (kind === 'on from the next word' && ws[k + 1]) say(canon(k + 1));
  if (kind.startsWith('another')) { if (other < 0) return { passed: true, again: -1, red: true }; say(canon(other)); }
  if (kind === 'the word before it') { if (!k) return { passed: true, again: -1, red: true }; say(canon(k - 1)); }
  run(t + 2400);
  if (kind === 'another word, twice' && live.next === k) { speak(); t += 500; say(canon(other)); run(t + 2400); }
  return { passed: live.next > k, again, red: live.slips.has(k) };
}

(DATA ? test : test.skip)('answers after the app has said the word', () => {
  const L: [string, typeof now][] = [['now', now]];
  if (process.env.TASMEE_OLD) L.unshift(['before', require('@/tasmee/liveOld') as typeof now]);
  const out: string[] = [];
  const seen = new Set<string>();
  const ayat: W[][] = [];
  for (const f of fs.readdirSync(DATA).filter((x) => /_\d{6}\.json$/.test(x))) {
    const x = JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
    const id = `${x.surah}:${x.ayah}`;
    if (seen.has(id) || ayat.length >= 26) continue;
    seen.add(id);
    ayat.push(x.reference.slice(0, 22).map((w: { units: number[]; forms: { units: number[] }[] }) => ({ ayah: 0, forms: [clean(w.units), ...w.forms.map((q) => clean(q.units))] })));
  }
  for (const kind of KINDS)
    for (const [name, lib] of L) {
      let n = 0, passed = 0, again = 0, red = 0;
      for (const ws of ayat) for (let k = 0; k < ws.length; k++) {
        const r = one(lib, ws, k, kind);
        if (r.again < 0) continue;
        n++; if (r.passed) passed++; if (r.again) again++; if (r.red) red++;
      }
      out.push(`${kind.padEnd(24)} ${name.padEnd(7)} goes on ${passed}/${n} = ${((passed / n) * 100).toFixed(1)}% · told again ${((again / n) * 100).toFixed(1)}% · counted a mistake ${((red / n) * 100).toFixed(1)}%`);
    }
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', out.join('\n'));
  expect(out.length).toBeGreaterThan(0);
}, 200000);
