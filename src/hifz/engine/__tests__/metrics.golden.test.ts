/** Comparison, challenges, similar ayat and search, against the approved prototype itself. */
import fs from 'node:fs';
import path from 'node:path';

import type { EventKind, HifzEvent } from '../events';
import { challengeNow, newFaces, regularity, reviewFaces, type Target } from '../metrics';
import { findText } from '../search';
import { canAsk, difference, isDifference, question, type Pair, type QuestionType } from '../similar';
import type { Segs } from '../segs';
import { norm } from '../segs';

type Row = { id: string; d: number; k: EventKind; nw: Segs; ks: Segs; pr: boolean };
const golden = jest.requireActual('./golden.json') as {
  metrics: {
    log: Row[]; from: number; to: number; today: number; H: { d: number; L: number[] }[]; gone: Segs; wd: number[] | null;
    nw: number; rv: number; reg: object; ch: ['new5' | 'rev5' | 'reg7' | 'ses5', number, number][];
  }[];
  similar: { pair: Pair; diff: [number[], number[]]; ask: string[]; start: (number | null)[]; fits: { k: 0 | 1; sel: number[]; ok: boolean }[] }[];
  search: { q: string; n: number; first: object[] }[];
};
const text = fs.readFileSync(path.join(__dirname, '../../../../assets/mushaf/hafs-v22.txt'), 'utf8').trim().split('\n');

it('new, reviewed, regular, and the four challenges', () => {
  for (const m of golden.metrics) {
    const E: HifzEvent[] = [
      { id: '', day: 0, kind: 'prior', nw: norm(m.gone), edited_at: 0 },
      ...m.log.map((x) => ({ id: x.id, day: x.d, kind: x.k, nw: norm(x.nw), ks: norm(x.ks), pr: x.pr ? ([[1, 1]] as Segs) : undefined, edited_at: 0 })),
    ];
    expect(newFaces(E, m.from, m.to)).toBeCloseTo(m.nw, 3);
    expect(reviewFaces(E, m.from, m.to)).toBeCloseTo(m.rv, 3);
    expect(regularity(E, m.from, m.to, m.H, m.today)).toEqual(m.reg);
    for (const [k, now, max] of m.ch) {
      const t: Target = { m: ({ new5: 'new', rev5: 'review', reg7: 'days', ses5: 'revs' } as const)[k], n: max };
      const c = { t, from: m.from, to: m.from + (k === 'reg7' || k === 'ses5' ? 6 : 29), wd: k === 'reg7' ? m.wd : null };
      if (k !== 'ses5') expect(challengeNow(E, c, k === 'reg7' ? m.today : c.to)).toBeCloseTo(Math.min(now, max), 3);
    }
  }
});

it('similar ayat: where they differ, what can be asked, which answers are right', () => {
  for (const x of golden.similar) {
    expect(difference(text, x.pair).map((s) => [...s])).toEqual(x.diff);
    const ask = ([0, 1] as const).flatMap((k) =>
      (['dif', 'cpl', 'sur'] as QuestionType[]).filter((ty) => question(text, x.pair, ty, k)).map((ty) => `${ty}${k}`),
    );
    expect(ask).toEqual(x.ask);
    expect(canAsk(text, x.pair)).toBe(x.ask.length > 0);
    ([0, 1] as const).forEach((k) => {
      const q = question(text, x.pair, 'cpl', k);
      expect(q?.ty === 'cpl' ? q.i : null).toBe(x.start[k]);
    });
    for (const f of x.fits) {
      const n = difference(text, x.pair)[f.k].size;
      expect(isDifference(text, { ty: 'dif', pair: x.pair, k: f.k, n }, f.sel)).toBe(f.ok);
    }
  }
});

it('every question has one right answer, taken from the ayah itself', () => {
  for (const { pair } of golden.similar)
    for (const k of [0, 1] as const) {
      const dif = question(text, pair, 'dif', k);
      if (dif) expect(isDifference(text, dif, [...difference(text, pair)[k]])).toBe(true);
      const cpl = question(text, pair, 'cpl', k);
      if (cpl?.ty === 'cpl') {
        expect(text[pair[k]]).toContain(cpl.choices[cpl.answer]);
        expect(text[pair[k]]).not.toContain(cpl.choices[1 - cpl.answer]);
      }
      const sur = question(text, pair, 'sur', k);
      if (sur?.ty === 'sur') expect(new Set(sur.choices).size).toBe(4);
    }
});

it.each(golden.search.map((x) => [x.q, x] as const))('search: %s', (_q, x) => {
  const L = findText(text, x.q);
  expect({ n: L.length, first: L.slice(0, 8) }).toEqual({ n: x.n, first: x.first });
});
