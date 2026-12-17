/**
 * The places that resemble each other, two ayat at a time. Built by
 * scripts/hifz/build-similar.mjs from a list hand-picked for huffaz on the work
 * of Qari Idrees al-Asim; every pair was checked against the approved text.
 * Replaced by an OTA update: raise `v` there.
 */
import { suraOf } from '../engine/quran';
import { pairKey, type Pair } from '../engine/similar';
import type { Segs } from '../engine/segs';
import { ar, nOf, suraName } from '../model/words';
import file from './similar.json';

export const PAIRS = file.pairs as unknown as readonly Pair[];
const onlySeen = new Set<string>(file.see);
/** Whether a question can be made from it; the rest are for browsing. Worked out beforehand: too slow for a phone. */
export const asks = (p: Pair): boolean => !onlySeen.has(pairKey(p));

export const REVIEW_NOTE = 'القائمة من جمع الحافظ وقار أحمد، اعتمادًا على عمل القارئ إدريس العاصم رحمه الله، ولم يراجعها مختص بعد.';
export const sameSura = ([x, y]: Pair): boolean => suraOf(x) === suraOf(y);
export const touches = (p: Pair, L: Segs): boolean => p.some((g) => L.some(([a, b]) => g >= a && g <= b));
export const pairName = (p: Pair): string => p.map((g) => `${suraName(suraOf(g))} ${ar(nOf(g))}`).join(' · ');
