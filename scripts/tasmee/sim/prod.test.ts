/**
 * Students' reports from production (tasmee_reports, kind 1) tried again with today's rules: the
 * sounds they sent, and the engine's measures that went with them.
 *
 *   TASMEE_PROD=<jsonl of the rows> TASMEE_SIM_DATA=<folder of res files, for the words of the passage> TASMEE_SIM_OUT=<out.txt> \
 *     npx jest --rootDir . --testMatch "<rootDir>/scripts/tasmee/sim/prod.test.ts"
 */
import * as fs from 'fs';
import * as path from 'path';

import { mergeVerdict, planSegments, type JudgeWord } from '@/tasmee/judge';
import { Follower, startLive, step } from '@/tasmee/live';
import { Opening } from '@/tasmee/opening';

const PROD = process.env.TASMEE_PROD ?? '';
const DATA = process.env.TASMEE_SIM_DATA ?? '';
const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const SURA = [7, 286];

(PROD ? test : test.skip)('production takes', () => {
  const lines: string[] = [];
  for (const l of fs.readFileSync(PROD, 'utf8').split('\n')) {
    if (!l.trim()) continue;
    const r = JSON.parse(l);
    if (r.kind !== 1 || r.b > 43) continue;
    const ws: JudgeWord[] = [];
    for (let g = r.a; g <= r.b; g++) {
      const s = g < SURA[0] ? 1 : 2;
      const y = s === 1 ? g + 1 : g - 6;
      const f = path.join(DATA, `dosari_${String(s).padStart(3, '0')}${String(y).padStart(3, '0')}.json`);
      const clean = (u: number[]) => u.filter((x) => x > 1);
      for (const x of JSON.parse(fs.readFileSync(f, 'utf8')).reference) {
        const forms = [clean(x.units)];
        const seen = new Map([[forms[0].join(), 0]]);
        const wasl = [false];
        for (const q of x.forms) {
          const u = clean(q.units);
          const at = seen.get(u.join());
          if (at === undefined) { seen.set(u.join(), forms.length); forms.push(u); wasl.push(q.end === 'WASL'); } else if (q.end === 'WASL') wasl[at] = true;
        }
        ws.push({ forms, wasl, ayah: g, madd: [] });
      }
    }
    let at = 0;
    const toks: { id: number; firstMs: number; lastMs: number }[] = [];
    for (let i = 0; i < r.x.t.length; i += 3) { at += r.x.t[i + 1]; toks.push({ id: r.x.t[i], firstMs: at, lastMs: at + r.x.t[i + 2] }); }
    const f = new Follower(ws);
    const o = new Opening<(typeof toks)[number]>(ws);
    let live = startLive(ws.length);
    const w = (k: number) => ws[k].forms[0].map((u) => N[u]).join('');
    const buzz: string[] = [];
    const end = toks[toks.length - 1].firstMs + 1500;
    for (let T = 320; T <= end; T += 320) {
      const h = o.pass(toks.filter((t) => t.firstMs <= T - 380), T + 400);
      const ms = h.map((t) => t.firstMs);
      const s = step(live, f.feed(h.map((t) => t.id), r.x.hold ? { ms, floor: live.floor, next: live.next } : undefined), ms, { hold: r.x.hold, again: true, count: true, lenient: 0 }, T + 400);
      live = s.state;
      if (s.buzz !== null) buzz.push(w(s.buzz));
    }
    const tok = o.pass(toks, 1e9, true);
    const heard = tok.map((t) => t.id);
    const res = f.feed(heard);
    const plan = planSegments(ws, res, tok);
    const sites = plan.segments.map((_, si) => ({
      sites: plan.at[si].flatMap(([k, u], pos) => {
        const m = r.x.m?.sites.find((q: number[]) => q[0] === k && q[1] === u);
        return m ? [{ pos, exp: m[5], flag: { cls: m[2], kind: /del/.test(m[2]) ? 'del' : /ins/.test(m[2]) ? 'ins' : 'sub', fused: m[3], margin: m[4], got: m[6] } }] : [];
      }),
      tajweed: {},
    }));
    const v = mergeVerdict(ws, res, plan, { wordTaus: {}, segments: sites } as never, { experimental: false, heard, times: tok });
    lines.push(`#${r.id} read ${live.next}/${ws.length} stops [${buzz.join(' ')}] was [${r.x.notes.map((n: { word: string; mark: string }) => `${n.word}:${n.mark}`).join(' ')}]`);
    lines.push(`   now [${v.marks.flatMap((m, k) => (m === 'ok' || m === 'pending' || m === 'current' ? [] : [`${w(k)}:${m}:${v.edits[k].map((e) => `${e.kind}${e.at}${'exp' in e ? N[e.exp] : ''}>${'got' in e ? N[e.got] : ''}`).join(',')}`])).join(' | ')}]`);
  }
  fs.writeFileSync(process.env.TASMEE_SIM_OUT ?? '', lines.join('\n'));
  expect(lines.length).toBeGreaterThan(0);
});
