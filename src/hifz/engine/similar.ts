/**
 * Similar ayat: where two ayat differ, and the questions made from them (port of
 * the prototype's diffW and f-mq.js). Everything shown comes from the approved
 * text by ayah number: no composed text, no choice that is not a real ayah.
 */
import { inOrder, type HifzEvent, type QuizAnswer } from './events';
import { suraOf, suraStart } from './quran';

/** A group of ayat that resemble each other, two at a time. */
export type Pair = readonly [number, number];
export type QuestionType = QuizAnswer['ty'];
export type Question = { pair: Pair; /** The ayah asked about: pair[k]. */ k: 0 | 1 } & (
  | { ty: 'dif'; n: number }
  | { ty: 'cpl'; /** Words shared at the start. */ i: number; choices: string[]; answer: number }
  | { ty: 'sur'; /** The other sura has these very words: show the ayah before it too. */ same: boolean; choices: number[]; answer: number }
);

const wordsOf = (text: readonly string[], g: number): string[] => text[g].split(' ');
/** Letters only: no vowels, no marks of stopping. '' for a mark standing alone. */
export const lettersOf = (w: string): string =>
  w.replace(/[ٰۥۦ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/[^ء-ي]|ـ/g, '');
const bareWords = (text: readonly string[], g: number) => wordsOf(text, g).map(lettersOf);
/** Kept: a question about a sura looks through every ayah of the suras near it. */
const bareOf = new WeakMap<readonly string[], Map<number, string>>();
function bareAyah(text: readonly string[], g: number): string {
  let m = bareOf.get(text);
  if (!m) bareOf.set(text, (m = new Map()));
  let t = m.get(g);
  if (t === undefined) m.set(g, (t = bareWords(text, g).filter(Boolean).join(' ')));
  return t;
}

/** Word numbers outside the longest run common to both ayat. */
export function difference(text: readonly string[], [g1, g2]: Pair): [Set<number>, Set<number>] {
  const A = bareWords(text, g1);
  const B = bareWords(text, g2);
  const n = A.length;
  const m = B.length;
  const D = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) D[i][j] = A[i] === B[j] ? D[i + 1][j + 1] + 1 : Math.max(D[i + 1][j], D[i][j + 1]);
  const x = new Set<number>();
  const y = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      i++;
      j++;
    } else if (D[i + 1][j] >= D[i][j + 1]) x.add(i++);
    else y.add(j++);
  }
  while (i < n) x.add(i++);
  while (j < m) y.add(j++);
  for (const k of [...x]) if (!A[k]) x.delete(k);
  for (const k of [...y]) if (!B[k]) y.delete(k);
  return [x, y];
}

/** Right when what is left after taking the chosen words out is found in the other ayah, in order. */
export function isDifference(text: readonly string[], q: Question, chosen: readonly number[]): boolean {
  if (q.ty !== 'dif' || chosen.length !== q.n) return false;
  const A = bareWords(text, q.pair[q.k]);
  const B = bareWords(text, q.pair[1 - q.k]).filter(Boolean);
  let j = 0;
  for (let i = 0; i < A.length; i++) {
    if (!A[i] || chosen.includes(i)) continue;
    while (j < B.length && B[j] !== A[i]) j++;
    if (j++ >= B.length) return false;
  }
  return true;
}

type Random = () => number;
function shuffled<T>(list: readonly T[], random: Random): T[] {
  const L = [...list];
  for (let i = L.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [L[i], L[j]] = [L[j], L[i]];
  }
  return L;
}

/** A question of this type about pair[k], or null when its condition does not hold. */
export function question(text: readonly string[], pair: Pair, ty: QuestionType, k: 0 | 1, random: Random = Math.random): Question | null {
  const g = pair[k];
  const o = pair[1 - k];
  if (ty === 'dif') {
    if (wordsOf(text, g).length > 30) return null;
    const n = difference(text, pair)[k].size;
    return n > 0 && n <= 5 ? { ty, pair, k, n } : null;
  }
  if (ty === 'cpl') {
    const A = bareWords(text, g);
    const B = bareWords(text, o);
    let i = 0;
    while (i < A.length && A[i] === B[i]) i++;
    if (i < 2 || i >= A.length || i >= B.length || !A[i] || !B[i]) return null;
    const rest = (x: number) => wordsOf(text, x).slice(i, i + 4).join(' ');
    const mine = rest(g);
    const other = rest(o);
    if (mine === other) return null;
    const first = random() < 0.5;
    return { ty, pair, k, i, choices: first ? [mine, other] : [other, mine], answer: first ? 0 : 1 };
  }
  const s = suraOf(g);
  const s2 = suraOf(o);
  if (s === s2) return null;
  const t = bareAyah(text, g);
  /** Where a sura has these very words. */
  const inSura = (x: number): number[] => {
    const at: number[] = [];
    for (let a = suraStart(x); a < suraStart(x + 1); a++) if (bareAyah(text, a) === t) at.push(a);
    return at;
  };
  const twins = inSura(s2);
  const same = twins.length > 0;
  // Told apart by the ayah before it, so there must be one, and not the same one.
  if (same && (g === suraStart(s) || twins.some((a) => a > suraStart(s2) && bareAyah(text, a - 1) === bareAyah(text, g - 1)))) return null;
  const near: number[] = [];
  for (let x = Math.max(0, s - 12); x <= Math.min(113, s + 12); x++) if (x !== s && x !== s2 && !inSura(x).length) near.push(x);
  const choices = shuffled([s, s2, ...shuffled(near, random).slice(0, 2)], random);
  return { ty, pair, k, same, choices, answer: choices.indexOf(s) };
}

const TYPES: readonly QuestionType[] = ['dif', 'cpl', 'sur'];
/** Every type that can be asked about a pair, one question each, shuffled. */
export function questionsOf(text: readonly string[], pair: Pair, random: Random = Math.random): Question[] {
  return shuffled(
    TYPES.flatMap((ty) => {
      const k = random() < 0.5 ? 0 : 1;
      const q = question(text, pair, ty, k, random) ?? question(text, pair, ty, k ? 0 : 1, random);
      return q ? [q] : [];
    }),
    random,
  );
}
/** Slow over a long list: the app asks data/similar.ts instead. */
export const canAsk = (text: readonly string[], pair: Pair): boolean => questionsOf(text, pair, () => 0).length > 0;

// ── Results and what comes first ──
export type PairResult = { n: number; wrong: number; /** Right answers in a row since the last wrong one. */ run: number; day: number; wrongType: QuestionType | null };
export const pairKey = (p: Pair): string => `${p[0]}-${p[1]}`;
export function quizResults(events: readonly HifzEvent[]): Map<string, PairResult> {
  const out = new Map<string, PairResult>();
  for (const e of events.filter((x) => x.kind === 'quiz' && !x.deleted).sort(inOrder))
    for (const q of e.quiz ?? []) {
      const key = pairKey([q.a, q.b]);
      const r = out.get(key) ?? { n: 0, wrong: 0, run: 0, day: 0, wrongType: null };
      out.set(key, {
        n: r.n + 1,
        wrong: r.wrong + (q.ok ? 0 : 1),
        run: q.ok ? r.run + 1 : 0,
        day: e.day,
        wrongType: q.ok ? r.wrongType : q.ty,
      });
    }
  return out;
}
/** Wrong twice or more, and not yet right twice in a row since. */
export const isRepeated = (r: PairResult | undefined): boolean => !!r && r.wrong >= 2 && r.run < 2;
const rank = (r: PairResult | undefined): number => (isRepeated(r) ? 0 : !r ? 2 : r.run === 0 ? 1 : 3);

/** Up to `max` questions: what keeps going wrong, then last time's mistakes, then never asked, then the oldest. */
export function buildQuiz(text: readonly string[], pairs: readonly Pair[], results: ReadonlyMap<string, PairResult>, max = 10, random: Random = Math.random): Question[] {
  const of = (p: Pair) => results.get(pairKey(p));
  const inTurn = shuffled(pairs, random).sort((a, b) => rank(of(a)) - rank(of(b)) || (of(a)?.day ?? 0) - (of(b)?.day ?? 0));
  const made = new Map<Pair, { L: Question[]; missed: boolean }>();
  // Made when its turn comes: the list is long, the quiz is ten.
  const questionsFor = (p: Pair) => {
    let x = made.get(p);
    if (!x) {
      const L = questionsOf(text, p, random);
      const r = of(p);
      // Ask the kind that went wrong last time first.
      if (r && !r.run) L.sort((a, b) => Number(b.ty === r.wrongType) - Number(a.ty === r.wrongType));
      made.set(p, (x = { L, missed: !!r && !r.run }));
    }
    return x;
  };
  const out: Question[] = [];
  const used: Record<QuestionType, number> = { dif: 0, cpl: 0, sur: 0 };
  for (let round = 0; round < 2; round++)
    for (const p of inTurn) {
      if (out.length >= max) return out;
      const { L, missed } = questionsFor(p);
      if (!L.length) continue;
      if (round === 0 && !missed) L.sort((a, b) => used[a.ty] - used[b.ty]);
      const q = L.shift()!;
      used[q.ty]++;
      out.push(q);
    }
  return out;
}
