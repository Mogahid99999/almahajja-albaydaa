/** Starting an exam, from wherever the student is, and what exams are called. */
import { loadQuranText } from '@/mushaf/text';

import { DATA, READY, readyName, readyQuestions, type Ready } from '../data/exams';
import { touches } from '../data/similar';
import { newId, type ExamMode, type HifzEvent } from '../engine/events';
import { buildExam, reshuffle, shuffled, type Difficulty, type ExamType, type Question, TYPES } from '../engine/exam';
import { levelOf } from '../engine/metrics';
import { keptOf } from '../engine/plan';
import { juzStart, suraStart } from '../engine/quran';
import { both, has, norm, some, union, type Seg, type Segs } from '../engine/segs';
import { pairKey, type Pair } from '../engine/similar';
import { examsOf, mistakesOf, recentKeys, type Mistake } from '../model/exam';
import { ar, nMin, pageSeg } from '../model/words';
import { endExam, keepExam, say, similarOf, spotsOf, useHifz } from '../store';
import { swapTo, to } from './go';

export const TYPE_NAME: Record<ExamType, string> = { next: 'استحضار الحفظ', cpl: 'إكمال الآيات', mt: 'المتشابهات', sura: 'اسم السورة', vow: 'ضبط الحركات', ord: 'تتابع السور' };
const MODE: Record<ExamMode, string> = { new: 'اختبار جديد', fit: 'اختبار يناسبك', ready: 'اختبار جاهز', mt: 'اختبار المتشابهات', redo: 'تدريب على الأخطاء' };
export const examName = (x: { m: ExamMode; t?: string }): string => {
  const r = x.t ? READY.find((y) => y.id === x.t) : undefined;
  return r ? readyName(r) : MODE[x.m];
};

export const limitText = (lim?: number): string => (lim ? nMin(lim) : 'بلا وقت محدد');
/** How long it took, and the limit it had. */
export const tookText = (e: HifzEvent): string => `${nMin(Math.round((e.dur ?? 0) / 60))}${e.exam?.lim ? ` من ${ar(e.exam.lim)}` : ''}${e.exam?.out ? '، وانتهى الوقت' : ''}`;

/** Open these questions. One left unfinished is recorded with what was answered in it. */
export async function startExam(m: ExamMode, L: Question[], { t, lim, lv, replace }: { t?: string; lim?: number; lv?: Difficulty; replace?: boolean } = {}): Promise<void> {
  if (!L.length) return;
  await endExam().catch(() => {});
  keepExam({ id: newId(), m, ...(t ? { t } : {}), L, done: [], dur: 0, ...(lim ? { lim, at: Date.now() } : {}), ...(lv ? { lv } : {}) });
  (replace ? swapTo : to)('exam');
}
export const startReady = (x: Ready, lim?: number): Promise<void> => startExam('ready', readyQuestions(x).map((q) => reshuffle(q)), { t: x.id, lim });

export const savedPairs = (): Pair[] => DATA.pairs.filter((p) => similarOf(useHifz.getState().docs, pairKey(p)).sv);
export const segsOf = (L: readonly number[]): Segs => norm(L.map((g): Seg => [g, g]));

export type Ask = { scope: Segs; types: readonly ExamType[]; level: Difficulty; n: number; pairs?: readonly Pair[]; touch?: boolean; first?: readonly number[] };
export async function makeExam(x: Ask): Promise<Question[]> {
  const text = await loadQuranText();
  return buildExam({ ...x, text, data: DATA, recent: recentKeys(examsOf(useHifz.getState().events)) });
}
/** Similar ayat of one passage, right after it. */
export async function examSimilar(a: number, b: number): Promise<void> {
  const pairs = DATA.pairs.filter((p) => touches(p, [[a, b]]));
  await startExam('mt', await makeExam({ scope: [[a, b]], types: ['mt'], level: 'grow', n: 10, pairs, touch: true }), { lv: 'grow' });
}

/** Until there is something memorized: the last juz, the one most begin with. */
const BEGINNING: Segs = [[juzStart(29), suraStart(114) - 1]];
/** What this student needs: what went wrong, where they stumbled, what they saved, what is weak, today's portion; the rest from what they memorized. */
export function fitAsk(): Ask {
  const { st, docs, events, plan } = useHifz.getState();
  const K = keptOf(st);
  const learning = norm(st.ranges.filter((r) => r.st === 'learn').map((r): Seg => [r.a, r.b]));
  const mine = union(K, learning);
  const scope = some(mine) ? mine : BEGINNING;
  const wrong = mistakesOf(examsOf(events)).filter((m) => m.q.k !== 'ord').map((m) => m.q.g);
  const stumbles = shuffled(spotsOf(docs).filter((x) => x.stumble).map((x) => x.g), Math.random);
  const saved = shuffled(savedPairs().flat(), Math.random);
  const pages = shuffled(Array.from({ length: 604 }, (_, i) => pageSeg(i + 1)).filter((p) => levelOf(st, ...p) === 2), Math.random).slice(0, 4);
  const portion = both(norm(plan.items.flatMap((x) => x.segs)), scope).slice(0, 4);
  const any = ([a, b]: Seg) => a + Math.floor(Math.random() * (b - a + 1));
  const rest = shuffled([...stumbles.slice(0, 3), ...saved.slice(0, 2), ...pages.map(any), ...portion.map(any)], Math.random);
  const first = [...new Set([...wrong.slice(0, 3), ...rest])].filter((g) => has(scope, g) || wrong.includes(g));
  return { scope, types: TYPES, level: 'grow', n: 10, first };
}
export async function startFit(): Promise<void> {
  await startExam('fit', await makeExam(fitAsk()), { lv: 'grow' });
}
export const redoMistakes = (L: readonly Mistake[]): Promise<void> => startExam('redo', L.slice(0, 20).map((m) => reshuffle(m.q)));
/** Started by a press: what cannot be read is said, not thrown. */
export const run = (p: Promise<unknown>): void => void p.catch(() => say('تعذّر فتح الاختبار. حاول مرة أخرى.'));
