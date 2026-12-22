/**
 * Sets of ayat as sorted, disjoint, non-adjacent ranges of global ayah numbers
 * (0–6235, both ends included), and their size in pages («وجه»).
 */
import { AYAH_COUNT, juzStart, pageStart } from './quran';
import data from '../data/engine.json';

export type Seg = [a: number, b: number];
export type Segs = Seg[];

const MICRO = 1_000_000;
/** upTo[g] = weight of ayat 0 … g-1, in millionths of a page (exact integers). */
const upTo = new Float64Array(AYAH_COUNT + 1);
(data.weight as number[]).forEach((w, g) => {
  upTo[g + 1] = upTo[g] + w;
});

/** Any ranges, in any order, as a proper set. */
export function norm(list: readonly (readonly [number, number])[]): Segs {
  const out: Segs = [];
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const union = (x: Segs, y: Segs): Segs => (x.length === 0 ? y : y.length === 0 ? x : norm([...x, ...y]));

export function both(x: Segs, y: Segs): Segs {
  const out: Segs = [];
  for (let i = 0, j = 0; i < x.length && j < y.length; ) {
    const a = Math.max(x[i][0], y[j][0]);
    const b = Math.min(x[i][1], y[j][1]);
    if (a <= b) out.push([a, b]);
    if (x[i][1] < y[j][1]) i++;
    else j++;
  }
  return out;
}

export function minus(x: Segs, y: Segs): Segs {
  if (y.length === 0) return x;
  const out: Segs = [];
  let j = 0;
  for (const [a, b] of x) {
    let from = a;
    while (j < y.length && y[j][1] < a) j++;
    for (let k = j; k < y.length && y[k][0] <= b; k++) {
      if (y[k][0] > from) out.push([from, y[k][0] - 1]);
      from = Math.max(from, y[k][1] + 1);
    }
    if (from <= b) out.push([from, b]);
  }
  return out;
}

export const size = (s: Segs): number => s.reduce((n, [a, b]) => n + b - a + 1, 0);
export const some = (s: Segs): boolean => s.length > 0;
export function has(s: Segs, g: number): boolean {
  let lo = 0;
  let hi = s.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (g < s[m][0]) hi = m - 1;
    else if (g > s[m][1]) lo = m + 1;
    else return true;
  }
  return false;
}
/** Ascending ayah numbers → ranges. */
export function ofSorted(ayat: ArrayLike<number>): Segs {
  const out: Segs = [];
  for (let i = 0; i < ayat.length; i++) {
    const last = out[out.length - 1];
    if (last && last[1] === ayat[i] - 1) last[1] = ayat[i];
    else out.push([ayat[i], ayat[i]]);
  }
  return out;
}

export const microOf = (a: number, b: number): number => upTo[b + 1] - upTo[a];
export const weightOf = (g: number): number => microOf(g, g) / MICRO;
/** How many pages the set amounts to. */
export const faces = (s: Segs): number => s.reduce((t, [a, b]) => t + microOf(a, b), 0) / MICRO;
/** How many juz, each measured by its own length. */
export function juzCount(s: Segs): number {
  let t = 0;
  for (let j = 0; j < 30; j++) {
    const whole: Seg = [juzStart(j), juzStart(j + 1) - 1];
    const part = both(s, [whole]);
    if (part.length) t += (faces(part) * MICRO) / microOf(...whole);
  }
  return t;
}

/** Cut at page edges: [page index, the part of the set on it]. */
export function byPage(s: Segs, pageOf: (g: number) => number): [number, Segs][] {
  const out: [number, Segs][] = [];
  for (const [a, b] of s) {
    for (let from = a; from <= b; ) {
      const p = pageOf(from);
      const to = Math.min(b, pageStart(p + 1) - 1);
      const last = out[out.length - 1];
      if (last && last[0] === p) last[1].push([from, to]);
      else out.push([p, [[from, to]]]);
      from = to + 1;
    }
  }
  return out;
}
