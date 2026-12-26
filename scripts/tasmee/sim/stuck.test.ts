/**
 * What happens after the app has stopped him and said the word: students' takes, and answers written
 * by hand, followed with the app's voice as useListen runs it.
 *   TASMEE_PROD=<jsonl of the rows> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/stuck.test.ts"
 */
import * as fs from 'fs';

import type { FollowWord } from '@/tasmee/follow';
import { blame, Follower, startLive, step } from '@/tasmee/live';

const PROD = process.env.TASMEE_PROD ?? '';
const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const ids = (s: string) => [...s].map((c) => N.indexOf(c));
const txt = (u: readonly number[]) => u.map((x) => N[x]).join('');
type Tok = { id: number; ms: number };
/** «a|b» = legal forms. */
const words = (s: string): (FollowWord & { ayah: number })[] => s.split(' ').map((w) => ({ ayah: 0, forms: w.split('|').map(ids) }));

const FATIHA = words('بiسمi|بiسم لAهi|لAه|ءaلAهi رaحمAنi|رaحمAن|ءaرaحمAنi|ءaرaحمAن رaحIم|رaحIمi|ءaرaحIم ءaلحaمدu|لحaمدu|ءaلحaمد لiلAهi|لiلAه رaبiل|رaبi|رaب عAلaمIنa|ءaلعAلaمIن|عAلaمIن رaحمAنi|رaحمAن|ءaرaحمAنi|ءaرaحمAن رaحIم|رaحIمi|ءaرaحIم مAلiكi|مAلiك يaومi|يaوم دIنi|دIن|ءaدIن');
const FAJR = words('لaذIنa|ءaلaذIنa|ءaلaذIن طaغaو|طaغaوu فiل|فI بiلAدi|ءaلبiلAد|بiلAد فaءaكثaرU فIهaل|فIهA|فIهa فaسAدa|ءaلفaسAد|فaسAد فaصaبa|فaصaب عaلaيهiم رaبuكa|رaبuك سaوطa|سaوط عaذAب|عaذAبi ءiنa رaبaكa|رaبaك لaبiل|لaبi مiرصAدi|مiرصAد|ءaلمiرصAد');

function run(ws: (FollowWord & { ayah: number })[], toks: Tok[], o: { tries: number; dur?: number; reply?: Tok[]; until?: number }): string {
  const f = new Follower(ws);
  let live = startLive(ws.length);
  const w = (k: number) => (k < ws.length ? txt(ws[k].forms[0]) : 'END');
  const out: string[] = [];
  let speak = -1;
  let base = -1;
  const tries = new Map<number, number>();
  let all = toks.slice();
  let end = (all[all.length - 1]?.ms ?? 0) + 4000;
  const mode = { hold: true, again: true, count: true, lenient: 0 as const };
  for (let T = 320; T <= end; T += 320) {
    if (speak >= 0) {
      if (T < speak) continue;
      live = blame(live, [], T + 400, mode);
      speak = -1;
      if (o.reply && base < 0) {
        base = T;
        all = all.filter((t) => t.ms < T).concat(o.reply.map((t) => ({ id: t.id, ms: t.ms + T })));
        end = all[all.length - 1].ms + 4000;
      }
    }
    const h = all.filter((t) => t.ms <= T - 380);
    const ms = h.map((t) => t.ms);
    const r = f.feed(h.map((t) => t.id), { ms, floor: live.floor, next: live.next });
    const s = step(live, r, ms, mode, T + 400);
    if (process.env.TASMEE_TRACE && s.tried !== null) out.push(`{${r.marks.map((m, k) => (r.span[k][0] < 0 ? '' : `${k}${m}${r.solid[k] ? '' : '?'}:${txt(h.slice(r.span[k][0], r.span[k][1] + 1).map((t) => t.id))}`)).filter(Boolean).slice(-4).join(' ')} floor ${live.floor} | ${h.filter((t) => t.ms >= live.floor).map((t) => N[t.id]).join('')}}`);
    if (s.state.next !== live.next) out.push(`${(T / 1000).toFixed(1)}>${w(s.state.next)}`);
    live = s.state;
    if (s.tried !== null) {
      const n = (tries.get(s.tried) ?? 0) + 1;
      tries.set(s.tried, n);
      out.push(`${(T / 1000).toFixed(1)}!${w(s.tried)}`);
      if (n >= o.tries) {
        out.push('SAY');
        live = blame(live, [s.tried], T + 400, mode);
        tries.set(s.tried, o.tries - 1);
        speak = T + (o.dur ?? 1500);
      }
    }
  }
  return `next=${w(live.next)} [${live.next}/${ws.length}]  ${out.join(' ')}`;
}
/** «…» with pauses written as numbers of ms; each sound 120 ms. */
const say = (s: string, at = 0): Tok[] => {
  let t = at;
  return s.split(' ').flatMap((p) => (/^\d+$/.test(p) ? ((t += Number(p)), []) : ids(p).map((id) => ({ id, ms: (t += 120) }))));
};

(PROD ? test : test.skip)('after the app has said the word', () => {
  const L: string[] = [];
  const rows = new Map(fs.readFileSync(PROD, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.id, r]));
  const take = (id: number, a = 0, b = 1e9): Tok[] => {
    let at = 0;
    const t: Tok[] = [];
    const x = rows.get(id).x.t as number[];
    for (let i = 0; i < x.length; i += 3) { at += x[i + 1]; if (at >= a * 1000 && at < b * 1000) t.push({ id: x[i], ms: at - a * 1000 }); }
    return t;
  };
  L.push('#28 as it was: ' + run(FATIHA, take(28), { tries: 3 }));
  for (const dur of [800, 1500, 2200]) {
    L.push(`#28 voice at once, ${dur}: ` + run(FATIHA, take(28), { tries: 1, dur }));
    L.push(`#26 from 46 s, ${dur}: ` + run(FAJR, take(26, 43, 88), { tries: 1, dur }));
  }
  const slip = say('بiسمiلAه 600 ءaلحaمدuلiلAهiرaبiلعAلaمIن', 500);
  const replies: Record<string, string> = {
    'whole, after a moment': '900 ءaرaحمAنiرaحIم',
    'whole, at once': '0 ءaرaحمAنiرaحIم',
    'long madd': '900 ءaرaحمAنiرaحI 1200 م',
    'first sounds lost': '900 aحمAنiرaحI 1200 م',
    'more lost': '900 َمAنiرaحI 1200 م'.replace('َ', 'a'),
    'with a breath': '900 ءaرaحمAن 700 رaحIم',
    'breath, lost': '900 aمA 400 ن 900 رaحI 1200 م',
    'then on': '900 ءaرaحمAنiرaحIم 600 ءaلحaمدuلiلAهiرaبiلعAلaمIن',
    'lost, then on': '900 aمAنiرaحI 1200 م 600 لحaمدuلiلAهiرaبiلعAلaمIن',
    'from the ayah': '900 بiسمiلAهiرaحمAنiرaحIم',
  };
  for (const tries of [1, 3]) for (const [k, v] of Object.entries(replies)) L.push(`tries ${tries} | ${k}: ` + run(FATIHA, slip, { tries, dur: 1500, reply: say(v) }));
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', L.join('\n'));
  expect(L.length).toBeGreaterThan(0);
});
