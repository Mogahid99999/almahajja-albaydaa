/**
 * The ready-made exams: the same questions every time, for everyone. Built by
 * scripts/hifz/build-exams.ts from the approved text and checked by the same test
 * as the rest. To add or correct one, change it there and raise `v`: what
 * students already did keeps its own questions.
 */
import { ar, suraName } from '../model/words';
import { ofRow } from '../model/exam';
import type { Data, Question } from '../engine/exam';
import file from './exams.json';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { pairKey, type Pair } from '../engine/similar';
import { PAIRS } from './similar';
import vowels from './vowels.json';

/** The pairs an admin withdrew (0193) are left out of every exam. */
let kept: { off: readonly string[]; L: readonly Pair[] } | null = null;
function livePairs(): readonly Pair[] {
  const off = useHifzFlagsStore.getState().admin.off.similar;
  if (!off.length) return PAIRS;
  if (kept?.off !== off) kept = { off, L: PAIRS.filter((p) => !off.includes(pairKey(p))) };
  return kept.L;
}
export const DATA: Data = {
  get pairs() {
    return livePairs();
  },
  vowels: vowels.forms,
};
export type Ready = { id: string; t: 'all' | 'juz' | 'sura'; i: number; q: number[][] };
export const READY = file.exams as Ready[];
export const readyName = (x: Pick<Ready, 't' | 'i'>): string => (x.t === 'sura' ? `سورة ${suraName(x.i)}` : x.t === 'juz' ? `الجزء ${ar(x.i + 1)}` : `القرآن كاملًا، الاختبار ${ar(x.i + 1)}`);
export const readyQuestions = (x: Ready): Question[] => x.q.flatMap((r) => ofRow(r)?.q ?? []);
