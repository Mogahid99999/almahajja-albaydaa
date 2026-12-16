/** Positions in the mushaf, 0-based, over the model the reader already ships. */
import layout from '@/mushaf/data/layout.json';

import data from '../data/engine.json';

export const AYAH_COUNT = 6236;
export const PAGE_COUNT = 604;
const PAGES = layout.P as number[];
const JUZ = layout.J as number[];
const SURAS = layout.S as unknown as [number, number, string, number][];
export const RUB = data.rub as number[];

const at = (list: number[], i: number) => (i < list.length ? list[i] : AYAH_COUNT);
function lastAtOrBefore(n: number, g: number, start: (i: number) => number): number {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (start(m) <= g) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/** First ayah of a unit; one past the last unit answers the end of the mushaf. */
export const pageStart = (p: number): number => at(PAGES, p);
export const juzStart = (j: number): number => at(JUZ, j);
export const hizbStart = (h: number): number => at(RUB, h * 4);
export const suraStart = (s: number): number => (s < 114 ? SURAS[s][0] : AYAH_COUNT);
export const pageOf = (g: number): number => lastAtOrBefore(604, g, pageStart);
export const juzOf = (g: number): number => lastAtOrBefore(30, g, juzStart);
export const suraOf = (g: number): number => lastAtOrBefore(114, g, suraStart);
/** Global number of ayah `n` (1-based) of sura `s` (1-based). */
export const G = (s: number, n: number): number => SURAS[s - 1][0] + n - 1;

/** Day numbers count from 1970-01-01, a Thursday; 0 = Sunday … 6 = Saturday. */
export const weekday = (day: number): number => (((day + 4) % 7) + 7) % 7;
