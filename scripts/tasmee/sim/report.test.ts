/**
 * A tester's take, replayed: the sounds his phone logged are fed again, chunk by chunk, to the
 * app's own following code, to see what it decided and why. Needs the report as JSON and the
 * passage's words as lists of sound names.
 *
 *   TASMEE_REPLAY=<report.json> TASMEE_REPLAY_WORDS=<words.json> TASMEE_SIM_OUT=<out.txt> npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/report.test.ts"
 */
import * as fs from 'fs';

import { blame, Follower, startLive, step, type LiveMode, type LiveState } from '@/tasmee/live';

const REP = process.env.TASMEE_REPLAY ?? '';
const WORDS = process.env.TASMEE_REPLAY_WORDS ?? '';
const OUT = process.env.TASMEE_SIM_OUT ?? '';

(REP && WORDS ? test : test.skip)('a logged take, replayed', () => {
  const rep = JSON.parse(fs.readFileSync(REP, 'utf8')) as { mode: LiveMode; log: Record<string, unknown>[] };
  const { names, words: text } = JSON.parse(fs.readFileSync(WORDS, 'utf8')) as { names: string[]; words: string[][][] };
  const id = (s: string) => names.indexOf(s);
  const ws = text.map((forms) => ({ ayah: 0, forms: forms.map((f) => f.map(id)) }));
  const f = new Follower(ws);
  let live: LiveState = startLive(ws.length);
  let tok: [number, number][] = [];
  const lines: string[] = [];
  const show = (ids: number[]) => ids.map((x) => names[x]).join('');
  let lastEnd = 0;
  let pending: Record<string, unknown> | null = null;
  for (let li = 0; li < rep.log.length; li++) {
    const l = rep.log[li];
    if ('chunk' in l) {
      const c = l as { from: number; endMs: number; tokens: [number, number, number][] };
      tok = tok.slice(0, c.from).concat(c.tokens.map((t): [number, number] => [t[0], t[1]]));
      lastEnd = c.endMs;
      pending = l;
    } else if ('step' in l && pending) {
      pending = null;
      const before = live;
      const r = f.feed(tok.map((t) => t[0]), rep.mode.hold && !process.env.TASMEE_REPLAY_OLD ? { ms: tok.map((t) => t[1]), floor: live.floor, next: live.next } : undefined);
      const s = step(live, r, tok.map((t) => t[1]), rep.mode, lastEnd + 400 + 400);
      live = s.state;
      const all = tok.length >= Number(process.env.TASMEE_REPLAY_FROM ?? 1e9) && tok.length <= Number(process.env.TASMEE_REPLAY_TO ?? 0);
      if (all || live.next !== before.next || s.buzz !== null || live.stuck !== before.stuck) {
        const upto = Math.min(ws.length, Math.max(live.next, before.next) + 3);
        lines.push(`tok=${tok.length} t=${lastEnd} next ${before.next}->${live.next} stuck=${live.stuck} buzz=${s.buzz} floor=${live.floor} | logged next=${(l as { next: number }).next}`);
        for (let k = Math.max(0, before.next - 1); k < upto; k++) {
          const [a, b] = r.span[k] ?? [-1, -1];
          lines.push(`     w${k} ${live.words[k]} mark=${r.marks[k]} diffs=${r.diffs[k]} heard=[${a < 0 ? '' : show(tok.slice(a, b + 1).map((t) => t[0]))}] at=${a < 0 ? '' : tok[a][1]} exp=[${show(ws[k].forms[Math.max(0, r.form[k])])}]`);
        }
      }
    } else if ('say' in l) {
      const ks = (l as { say: number[] }).say;
      // The phone's own clock for it: the floor its next step logged.
      const nxt = rep.log.slice(li + 1).find((x) => 'step' in x) as { floor: number } | undefined;
      live = blame(live, ks, (nxt?.floor ?? lastEnd + 800) - Number(process.env.TASMEE_REPLAY_EARLIER ?? 0), rep.mode);
      lines.push(`>> app said ${JSON.stringify(ks)}`);
    }
  }
  fs.writeFileSync(OUT, lines.join('\n'));
  expect(lines.length).toBeGreaterThan(0);
});
