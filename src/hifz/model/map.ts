/** The map of what is memorized: pages of each juz, by strength or by what the ward brings back. */
import { cyclePool, farPool, isLive, keptOf, nearPool, type HifzState } from '../engine/plan';
import { levelOf, type Level } from '../engine/metrics';
import { both, faces, minus, union, type Seg, type Segs } from '../engine/segs';
import { juzSeg, pageNo, pageSeg } from './words';

/** First and last page of a juz (a page may belong to two). */
export function juzPages(j: number): [number, number] {
  const [a, b] = juzSeg(j);
  return [pageNo(a), pageNo(b)];
}
export const pagesSeg = (x: number, y: number): Seg => [pageSeg(Math.min(x, y))[0], pageSeg(Math.max(x, y))[1]];
/** 604 levels, one per page. */
export const pageLevels = (st: HifzState): Level[] => Array.from({ length: 604 }, (_, i) => levelOf(st, ...pageSeg(i + 1)));

/** 1 being memorized · 2 near · 3 far · 4 in a cycle · 5 outside the ward. */
export type Kind = 0 | 1 | 2 | 3 | 4 | 5;
export function pageKinds(st: HifzState): Kind[] {
  const K = keptOf(st);
  const near = nearPool(st, K);
  const far = minus(farPool(st, K), near);
  const cycles = st.cycles.filter(isLive).reduce<Segs>((m, c) => union(m, both(cyclePool(c, K), K)), []);
  const inCycle = minus(minus(cycles, near), far);
  const rest = minus(minus(minus(K, near), far), inCycle);
  const learn = minus(st.ranges.filter((r) => r.st === 'learn').map((r): Seg => [r.a, r.b]), K);
  return Array.from({ length: 604 }, (_, i) => {
    const page: Segs = [pageSeg(i + 1)];
    const w = [0, learn, near, far, inCycle, rest].map((s) => (s === 0 ? 0 : faces(both(s as Segs, page))));
    w[0] = (faces(page) - w.reduce((t, x) => t + x, 0)) * 0.99;
    return w.indexOf(Math.max(...w)) as Kind;
  });
}
