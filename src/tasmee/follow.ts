/**
 * Following a recitation word by word (تسميع), engine-agnostic.
 *
 * The engine hears a sequence of sound units (ids); the reference says which units
 * each word of the passage should give. We align the two with a semi-global
 * alignment: what was heard must be explained entirely, but only a PREFIX of the
 * passage (the student is somewhere in it), and anything said before the passage
 * starts (استعاذة, a false start) is free.
 *
 *   score: match +1, substitution −1, a unit heard but not expected −1, a unit
 *   expected but not heard −1. The position is the passage prefix with the best score.
 *
 * Words entirely behind the position get a mark:
 *   ok       every unit heard as expected
 *   slip     one small difference (a vowel or a letter): «راجع هذه الكلمة»
 *   wrong    several differences: another word was said
 *   skipped  none of its units was heard
 * The word at the position is `current`; the ones after it stay `pending` (hidden).
 *
 * Banded: only the passage up to `band` units past the last position is aligned, so
 * a chunk costs O(heard × band) however long the passage.
 */

export type WordMark = 'pending' | 'current' | 'ok' | 'slip' | 'wrong' | 'skipped';

export type FollowWord = { units: number[] };

export type FollowResult = {
  /** Units of the passage consumed. */
  pos: number;
  /** Index of the word being recited (words.length when the passage is done). */
  current: number;
  marks: WordMark[];
  /** Per word: [expected units, differences]. */
  diffs: [number, number][];
};

const MATCH = 1;
const MISS = -1;

export function follow(
  words: readonly FollowWord[],
  heard: readonly number[],
  opts: { lastPos?: number; band?: number } = {},
): FollowResult {
  const ref: number[] = [];
  const wordOf: number[] = [];
  words.forEach((w, wi) => {
    for (const u of w.units) {
      ref.push(u);
      wordOf.push(wi);
    }
  });
  const n = Math.min(ref.length, (opts.lastPos ?? 0) + (opts.band ?? 400));
  const m = heard.length;

  // S[i][j]: best score explaining heard[0..j) with ref[0..i). Rows of n+1, one per j.
  const W = n + 1;
  const S = new Float64Array((m + 1) * W);
  const B = new Uint8Array((m + 1) * W); // 0 start, 1 diag, 2 up (heard extra), 3 left (ref missing)
  for (let i = 1; i <= n; i++) {
    S[i] = S[i - 1] + MISS;
    B[i] = 3;
  }
  for (let j = 1; j <= m; j++) {
    const row = j * W;
    const prev = (j - 1) * W;
    S[row] = 0; // anything before the passage is free
    B[row] = 0;
    const h = heard[j - 1];
    for (let i = 1; i <= n; i++) {
      const diag = S[prev + i - 1] + (ref[i - 1] === h ? MATCH : MISS);
      const up = S[prev + i] + MISS;
      const left = S[row + i - 1] + MISS;
      let best = diag;
      let b = 1;
      if (up > best) {
        best = up;
        b = 2;
      }
      if (left > best) {
        best = left;
        b = 3;
      }
      S[row + i] = best;
      B[row + i] = b;
    }
  }

  // Best passage prefix for everything heard (ties → the further position).
  let pos = 0;
  let bestScore = S[m * W];
  for (let i = 1; i <= n; i++) {
    if (S[m * W + i] >= bestScore) {
      bestScore = S[m * W + i];
      pos = i;
    }
  }

  // Walk back: count differences per word.
  const diffs: [number, number][] = words.map((w) => [w.units.length, 0]);
  const heardIn = new Array<number>(words.length).fill(0);
  let i = pos;
  let j = m;
  while (j > 0 || i > 0) {
    const b = j === 0 ? 3 : i === 0 ? 0 : B[j * W + i];
    if (b === 0) break; // the free start
    if (b === 1) {
      const w = wordOf[i - 1];
      if (ref[i - 1] !== heard[j - 1]) diffs[w][1]++;
      heardIn[w]++;
      i--;
      j--;
    } else if (b === 2) {
      // Heard but not expected: belongs to the word it sits in (or the one before the next).
      const w = i > 0 ? wordOf[i - 1] : 0;
      diffs[w][1]++;
      j--;
    } else {
      diffs[wordOf[i - 1]][1]++;
      i--;
    }
  }

  // The word at the position is the one being recited (or the next to recite).
  const current = pos >= ref.length ? words.length : wordOf[pos];
  const marks: WordMark[] = words.map((_, wi) => {
    if (wi > current) return 'pending';
    if (wi === current) return 'current';
    const [len, d] = diffs[wi];
    if (heardIn[wi] === 0 && len > 0) return 'skipped';
    if (d === 0) return 'ok';
    if (d === 1 || (len >= 6 && d / len <= 0.2)) return 'slip';
    return 'wrong';
  });
  return { pos, current, marks, diffs };
}
