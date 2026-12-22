/** Random places (prototype: f.js qSpots): one ayah from each page, with enough memorized after it to go on. */
import { keptOf, nearPool, unitsOf, type HifzState } from '../engine/plan';
import { suraOf, suraStart } from '../engine/quran';
import { both, has, minus, norm, type Segs } from '../engine/segs';
import { juzSeg } from './words';

export type Scope = 'far' | 'near' | 'all' | 'juz' | 'weak';
export const COUNTS = [1, 3, 5, 10, 15, 20, 30];
export type Place = { g: number; /** Ayat to go on with. */ n: number };
const lastOf = (g: number) => suraStart(suraOf(g) + 1) - 1;
/** The recent window, also while the ward is stopped. */
export const nearOf = (st: HifzState): Segs => nearPool({ ...st, rv: { ...st.rv, near: { ...st.rv.near, on: true } } });
export const farOf = (st: HifzState): Segs => minus(keptOf(st), nearOf(st));

export function scopePool(st: HifzState, sc: Scope, juz: number, weak: readonly number[]): Segs {
  if (sc === 'near') return nearOf(st);
  if (sc === 'far') return farOf(st);
  if (sc === 'weak') return norm(weak.map((g) => [g, g] as const));
  return sc === 'juz' ? both(keptOf(st), [juzSeg(juz)]) : keptOf(st);
}
/** One place from each page of the pool, at random among those with the most after them. */
export function places(st: HifzState, pool: Segs, weak: boolean, ahead: number, random: () => number = Math.random): Place[] {
  const K = keptOf(st);
  const run = (g: number) => {
    let n = 0;
    while (n < ahead && g + n + 1 <= lastOf(g) && (weak || has(K, g + n + 1))) n++;
    return n;
  };
  return unitsOf(pool, 'pages').flatMap((u) => {
    const L = u.s
      .flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))
      // A stumble on a sura's last ayah is asked from the one before it.
      .map((g) => (weak && g === lastOf(g) && g > suraStart(suraOf(g)) ? g - 1 : g))
      .map((g) => ({ g, n: run(g) }));
    const most = Math.max(...L.map((x) => x.n));
    const best = L.filter((x) => x.n === most);
    return most > 0 ? [best[Math.floor(random() * best.length)]] : [];
  });
}
export function shuffled<T>(L: readonly T[], random: () => number = Math.random): T[] {
  const out = [...L];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
