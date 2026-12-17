/**
 * Similar ayat, as [sura, ayah] (both from 1). A trial list from the approved
 * prototype until the QUL file is handed over: replace `LIST`, raise VERSION,
 * and the test in __tests__/similarFile.test.ts walks every pair of it.
 */
import { suraOf, suraStart } from '../engine/quran';
import type { Pair } from '../engine/similar';
import type { Segs } from '../engine/segs';
import { ar, nOf, suraName } from '../model/words';

export const VERSION = 1;
type Place = readonly [sura: number, ayah: number];
const LIST: readonly (readonly [Place, Place])[] = [
  [[2, 48], [2, 123]], [[2, 134], [2, 141]], [[18, 72], [18, 75]], [[67, 16], [67, 17]], [[74, 19], [74, 20]],
  [[78, 4], [78, 5]], [[82, 17], [82, 18]], [[83, 7], [83, 18]], [[94, 5], [94, 6]], [[9, 55], [9, 85]],
  [[2, 35], [7, 19]], [[2, 58], [7, 161]], [[2, 62], [5, 69]], [[9, 32], [61, 8]], [[59, 1], [61, 1]],
  [[56, 74], [69, 52]], [[79, 34], [80, 33]], [[81, 14], [82, 5]], [[82, 1], [84, 1]],
];
const at = ([s, n]: Place): number => suraStart(s - 1) + n - 1;
export const PAIRS: readonly Pair[] = LIST.map(([x, y]) => [at(x), at(y)] as const);

export const REVIEW_NOTE = 'قائمة تجريبية لم يراجعها مختص.';
export const sameSura = ([x, y]: Pair): boolean => suraOf(x) === suraOf(y);
export const touches = (p: Pair, L: Segs): boolean => p.some((g) => L.some(([a, b]) => g >= a && g <= b));
export const pairName = (p: Pair): string => p.map((g) => `${suraName(suraOf(g))} ${ar(nOf(g))}`).join(' · ');
