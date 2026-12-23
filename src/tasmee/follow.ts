/**
 * Following a recitation word by word (تسميع), engine-agnostic.
 *
 * The engine hears a sequence of sound units (ids). The reference says which units
 * each word of the passage gives, in EVERY legal form: read on (وصل), stopped on
 * (وقف: «ٱلرَّحِيمْ»), started on (ابتداء: «أَلْحَمْدُ»)… A word may be matched by
 * any of its forms, so a correct stop or start is never a mistake.
 *
 * Alignment (best total score; what was heard must all be explained, the passage only
 * up to where the student is):
 *   inside a word   match +1 · substitution −1 · unit heard but not expected −1 ·
 *                   unit expected but not heard −1
 *   skipping words  −SKIP_OPEN for the first, −SKIP_WORD for each further one, so
 *                   leaving out an ayah and going on costs little: the student is
 *                   followed to where he is, and what he left is marked `skipped`.
 *   before the passage (استعاذة, a false start) is free.
 *
 * Marks for words behind the position: ok · slip (one small difference: «راجع») ·
 * wrong (several) · skipped. The word at the position is `current`; later ones `pending`.
 */

export type WordMark = 'pending' | 'current' | 'ok' | 'slip' | 'wrong' | 'skipped';

/** forms[0] is the canonical reading; the others are the word's other legal forms. */
export type FollowWord = { forms: number[][] };

/** One difference inside a word, in unit ids: what was expected and what was heard. */
export type Edit =
  | { kind: 'sub'; exp: number; got: number; at: number }
  | { kind: 'del'; exp: number; at: number }
  | { kind: 'ins'; got: number; at: number };

export type FollowResult = {
  /** Index of the word being recited (words.length when the passage is done). */
  current: number;
  marks: WordMark[];
  /** Per word: [units of the form matched, differences]. */
  diffs: [number, number][];
  /** Per word: the form matched (−1 when not reached or skipped). */
  form: number[];
  /** Units heard between words that belong to no word (repetitions, noise, added speech). */
  extra: number;
  /** Per word: its differences in reading order (`at` = index in the matched form). */
  edits: Edit[][];
};

const MATCH = 1;
const MISS = -1;
/** Speech between two words (a repeated word, a breath, «وص…», a false start): cheaper than
 *  inside a word, and never counted against either word; it is reported as `extra`. */
const BETWEEN = -0.5;
const SKIP_OPEN = -3;
const SKIP_WORD = -0.25;
const NEG = -1e9;

// Ops stored per (row, node)
const OP_NONE = 0;
const OP_DIAG = 1; // heard[j-1] against unit u-1
const OP_UP = 2; // heard[j-1] not expected
const OP_LEFT = 3; // unit u-1 not heard
const OP_ENTER = 4; // word start, from the boundary before it
const OP_FROM_END = 5; // boundary, from the end of a form of the word before
const OP_FROM_SKIP = 6; // boundary, from skipping the word before
const OP_START = 7; // the free start
const OP_SKIP_OPEN = 8; // skip node, from the boundary before the skipped word
const OP_SKIP_EXT = 9; // skip node, from the skip node before

export function follow(
  words: readonly FollowWord[],
  heard: readonly number[],
  opts: { maxWord?: number } = {},
): FollowResult {
  const N = Math.min(words.length, opts.maxWord ?? words.length);
  // Node layout: boundary b (0..N), skip s (1..N: "word s-1 skipped"), then form cells.
  const bound = (w: number) => w;
  const skip = (w: number) => N + w; // valid for w ≥ 1
  let next = 2 * N + 1;
  const cellBase: number[][] = [];
  const formLen: number[][] = [];
  for (let w = 0; w < N; w++) {
    cellBase.push([]);
    formLen.push([]);
    for (const f of words[w].forms) {
      cellBase[w].push(next);
      formLen[w].push(f.length);
      next += f.length + 1;
    }
  }
  const K = next;
  // Per cell node: its word, form and unit (−1 for boundary and skip nodes).
  const nodeW = new Int32Array(K).fill(-1);
  const nodeV = new Int32Array(K).fill(-1);
  const nodeU = new Int32Array(K).fill(-1);
  for (let w = 0; w < N; w++)
    for (let v = 0; v < cellBase[w].length; v++)
      for (let u = 0; u <= formLen[w][v]; u++) {
        nodeW[cellBase[w][v] + u] = w;
        nodeV[cellBase[w][v] + u] = v;
        nodeU[cellBase[w][v] + u] = u;
      }
  const m = heard.length;
  const score = new Float64Array((m + 1) * K).fill(NEG);
  const op = new Uint8Array((m + 1) * K);
  const src = new Int32Array((m + 1) * K).fill(-1);

  for (let j = 0; j <= m; j++) {
    const row = j * K;
    const prev = (j - 1) * K;
    const h = j > 0 ? heard[j - 1] : -1;
    // The free start: before the passage, anything heard costs nothing.
    score[row + bound(0)] = 0;
    op[row + bound(0)] = OP_START;
    for (let w = 0; w < N; w++) {
      const b = score[row + bound(w)];
      let bestEnd = NEG;
      let bestEndNode = -1;
      words[w].forms.forEach((form, v) => {
        const base = cellBase[w][v];
        const L = formLen[w][v];
        for (let u = 0; u <= L; u++) {
          const c = base + u;
          let s = NEG;
          let o = OP_NONE;
          let from = -1;
          if (u === 0) {
            s = b;
            o = OP_ENTER;
            from = bound(w);
          } else {
            const left = score[row + c - 1] + MISS;
            if (left > s) {
              s = left;
              o = OP_LEFT;
              from = c - 1;
            }
          }
          if (j > 0) {
            if (u > 0) {
              const d = score[prev + c - 1] + (form[u - 1] === h ? MATCH : MISS);
              if (d > s) {
                s = d;
                o = OP_DIAG;
                from = c - 1;
              }
            }
            const up = score[prev + c] + (u === 0 || u === L ? BETWEEN : MISS);
            if (up > s) {
              s = up;
              o = OP_UP;
              from = c;
            }
          }
          score[row + c] = s;
          op[row + c] = o;
          src[row + c] = from;
        }
        const e = score[row + base + L];
        if (e > bestEnd) {
          bestEnd = e;
          bestEndNode = base + L;
        }
      });
      // Skipping word w.
      const sOpen = b + SKIP_OPEN;
      const sExt = w > 0 ? score[row + skip(w)] + SKIP_WORD : NEG;
      const sk = skip(w + 1);
      if (sExt > sOpen) {
        score[row + sk] = sExt;
        op[row + sk] = OP_SKIP_EXT;
        src[row + sk] = skip(w);
      } else {
        score[row + sk] = sOpen;
        op[row + sk] = OP_SKIP_OPEN;
        src[row + sk] = bound(w);
      }
      // The boundary after word w.
      const nb = bound(w + 1);
      // On a tie the skip wins: when a word repeats (ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ in the basmala and
      // in ayah 3), the words said are matched to the EARLIER place and the gap goes after them.
      if (bestEnd > score[row + sk]) {
        score[row + nb] = bestEnd;
        op[row + nb] = OP_FROM_END;
        src[row + nb] = bestEndNode;
      } else {
        score[row + nb] = score[row + sk];
        op[row + nb] = OP_FROM_SKIP;
        src[row + nb] = sk;
      }
    }
  }

  // Where the student is: the best node after everything heard (ties → further on).
  const last = m * K;
  let best = bound(0);
  let bestS = score[last + best];
  let bestRank = 0;
  const rankOf = (node: number): number => {
    if (node <= N) return node * 1000;
    if (node <= 2 * N) return -1; // a skip node is never where the student stands
    return nodeW[node] * 1000 + 1 + nodeU[node];
  };
  for (let node = 0; node < K; node++) {
    const s = score[last + node];
    if (s < bestS) continue;
    const r = rankOf(node);
    if (r < 0) continue;
    if (s > bestS || r > bestRank) {
      best = node;
      bestS = s;
      bestRank = r;
    }
  }

  // Locate a node: boundary/skip/cell → word, form, unit.
  const where = (node: number): { w: number; v: number; u: number } | null =>
    nodeW[node] < 0 ? null : { w: nodeW[node], v: nodeV[node], u: nodeU[node] };

  let current: number;
  if (best <= N) current = best;
  else {
    const p = where(best)!;
    current = p.u === formLen[p.w][p.v] ? p.w + 1 : p.w;
  }

  // Walk back.
  const diffs: [number, number][] = words.map((w) => [w.forms[0]?.length ?? 0, 0]);
  const form = words.map(() => -1);
  const heardIn = words.map(() => 0);
  const skipped = words.map(() => false);
  const missingFirst = words.map(() => false);
  const edits: Edit[][] = words.map(() => []);
  let extra = 0;
  let node = best;
  let j = m;
  for (let guard = 0; guard < (m + 2) * K; guard++) {
    const o = op[j * K + node];
    const from = src[j * K + node];
    if (o === OP_START || o === OP_NONE) break;
    if (o === OP_DIAG || o === OP_UP || o === OP_LEFT) {
      const p = where(node)!;
      form[p.w] = p.v;
      diffs[p.w][0] = formLen[p.w][p.v];
      const f = words[p.w].forms[p.v];
      if (o === OP_DIAG) {
        heardIn[p.w]++;
        if (f[p.u - 1] !== heard[j - 1]) {
          diffs[p.w][1]++;
          edits[p.w].unshift({ kind: 'sub', exp: f[p.u - 1], got: heard[j - 1], at: p.u - 1 });
        }
      } else if (o === OP_UP && (p.u === 0 || p.u === formLen[p.w][p.v])) {
        extra++;
      } else if (o === OP_UP) {
        diffs[p.w][1]++;
        edits[p.w].unshift({ kind: 'ins', got: heard[j - 1], at: p.u });
      } else {
        diffs[p.w][1]++;
        edits[p.w].unshift({ kind: 'del', exp: f[p.u - 1], at: p.u - 1 });
        if (p.u === 1) missingFirst[p.w] = true;
      }
      if (o !== OP_LEFT) j--;
    } else if (o === OP_SKIP_OPEN || o === OP_SKIP_EXT) {
      skipped[node - N - 1] = true;
    }
    node = from;
  }

  // Two equal sounds meeting at a word junction («ٱلرَّحِيمْ | مَٰلِكِ») are heard as one:
  // a missing FIRST unit equal to the last unit of the word before is not a mistake.
  for (let w = 1; w < words.length; w++) {
    if (!missingFirst[w] || form[w] < 0 || form[w - 1] < 0) continue;
    const before = words[w - 1].forms[form[w - 1]];
    if (before[before.length - 1] === words[w].forms[form[w]][0]) {
      diffs[w][1]--;
      edits[w] = edits[w].filter((e) => !(e.kind === 'del' && e.at === 0));
    }
  }

  const marks: WordMark[] = words.map((_, w) => {
    if (w > current) return 'pending';
    if (w === current) return 'current';
    if (skipped[w] || heardIn[w] === 0) return 'skipped';
    const [len, d] = diffs[w];
    if (d === 0) return 'ok';
    if (d === 1 || (len >= 6 && d / len <= 0.2)) return 'slip';
    return 'wrong';
  });
  return { current, marks, diffs, form, extra, edits };
}
