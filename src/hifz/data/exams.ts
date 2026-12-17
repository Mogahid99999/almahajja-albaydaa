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
import { PAIRS } from './similar';
import vowels from './vowels.json';

export const DATA: Data = { pairs: PAIRS, vowels: vowels.forms };
export type Ready = { id: string; t: 'all' | 'juz' | 'sura'; i: number; q: number[][] };
export const READY = file.exams as Ready[];
export const readyName = (x: Pick<Ready, 't' | 'i'>): string => (x.t === 'sura' ? `سورة ${suraName(x.i)}` : x.t === 'juz' ? `الجزء ${ar(x.i + 1)}` : `القرآن كاملًا، الاختبار ${ar(x.i + 1)}`);
export const readyQuestions = (x: Ready): Question[] => x.q.flatMap((r) => ofRow(r)?.q ?? []);
