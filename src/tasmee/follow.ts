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
 *   going back      −RESTART: the student returns to an earlier word (or to the start) and
 *                   reads again from there. A word read more than once is judged on its LAST
 *                   reading (a student who corrects himself is not wrong; one who spoils a
 *                   word on the second reading is). The earlier readings are reported as extra.
 *                   Once the passage is done, what follows counts as such a return only when it
 *                   is those words, and only where it is better than what he had read: a student
 *                   who read on into the next sura had it laid on the last words he had read well
 *                   (an-Naba 38–39, and «ٱللَّهِ ٱلرَّحۡمَٰنِ» of its basmala on «لَهُ ٱلرَّحۡمَٰنُ», 2026-12-26).
 *
 * Marks for words that were read: ok · slip (some sounds differ or are missing) · wrong
 * (another word: half or more of its consonants replaced by others) · skipped (left out while
 * later words were read). The word being read is `current`; unread ones `pending`.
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
  /** Per word: [first, last] index in `heard` of the units matched to it ([-1, -1] when none). */
  span: [number, number][];
  /** Indices in `heard` of the units that belong to no word (see `extra`). */
  extraAt: number[];
  /**
   * Per word: it was heard as itself — enough of its own consonants, and at most one that is not
   * its own. A word of the same measure («فالمدبرات» for «فالتاليات») or the tail of another
   * («…ـرا» for «ذكرا») is not. While reciting, only such a word counts as read.
   */
  solid: boolean[];
};

const MATCH = 1;
const MISS = -1;
/** Speech between two words (a repeated word, a breath, «وص…», a false start): cheaper than
 *  inside a word, and never counted against either word; it is reported as `extra`. */
const BETWEEN = -0.5;
const SKIP_OPEN = -3;
const SKIP_WORD = -0.25;
/** Going back to an earlier word and reading again from there. */
const RESTART = -2;
const NEG = -1e9;
/** After the passage's end, a return to earlier words differs from them in at most this share of its sounds. */
const RETURN_DIFFS = 0.34;
const AGAIN_DIFFS = 0.12;
const RETURN_WORDS = 3;
/** A word heard as itself: consonants not its own at most, and the share of its own consonants heard at least. */
const SOLID_FOREIGN = 1;
const SOLID_SHARE = 0.6;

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
const OP_RESTART = 10; // boundary, from a LATER boundary on the same row: the student went back

/** Vowel ids of the engine's vocabulary (a i u aa ii uu); every other unit is a consonant. */
const defaultIsVowel = (u: number) => u >= 31 && u <= 36;

/**
 * What one call leaves for the next on the same words: a row of the alignment depends only on the
 * row before it, so while the take grows only the rows of its new sounds are worked out. Without it
 * every result cost more than the last, and on slower phones the words came later and later.
 */
export type FollowMemo = { words?: readonly FollowWord[]; N?: number; heard?: number[]; rows?: number; score?: Float64Array; op?: Uint8Array; src?: Int32Array };

export function follow(
  words: readonly FollowWord[],
  heard: readonly number[],
  opts: { maxWord?: number; isVowel?: (u: number) => boolean; /** Kept by the caller between calls; `words` must then be the same array. */ memo?: FollowMemo } = {},
): FollowResult {
  const N = Math.min(words.length, opts.maxWord ?? words.length);
  const isVowel = opts.isVowel ?? defaultIsVowel;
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
  const memo = opts.memo ?? {};
  let done = 0; // rows that still stand
  if (memo.words === words && memo.N === N && memo.heard) {
    const old = memo.heard;
    while (done < old.length && done < m && old[done] === heard[done]) done++;
    done++; // row 0 is before any sound
  }
  if (!memo.rows || memo.rows < m + 1 || memo.words !== words || memo.N !== N) {
    const rows = opts.memo ? Math.max(64, (m + 1) * 2) : m + 1;
    const score2 = new Float64Array(rows * K).fill(NEG);
    const op2 = new Uint8Array(rows * K);
    const src2 = new Int32Array(rows * K).fill(-1);
    if (done) {
      score2.set(memo.score!.subarray(0, done * K));
      op2.set(memo.op!.subarray(0, done * K));
      src2.set(memo.src!.subarray(0, done * K));
    }
    Object.assign(memo, { words, N, rows, score: score2, op: op2, src: src2 });
  }
  memo.heard = heard.slice();
  const score = memo.score!;
  const op = memo.op!;
  const src = memo.src!;
  const back = new Float64Array(N + 1).fill(NEG);
  const backSrc = new Int32Array(N + 1).fill(-1);

  for (let j = done; j <= m; j++) {
    const row = j * K;
    const prev = (j - 1) * K;
    const h = j > 0 ? heard[j - 1] : -1;
    // Two sweeps: the second lets every boundary be reached by going back from the best later
    // boundary of the first. One is enough: going back and then forward again without hearing
    // anything only loses score, so no boundary can gain from a third.
    for (let sweep = 0; sweep < 2; sweep++) {
      if (sweep === 1) {
        let bestV = NEG;
        let bestW = -1;
        let any = false;
        for (let w = N - 1; w >= 0; w--) {
          const v = score[row + bound(w + 1)];
          if (v > bestV) {
            bestV = v;
            bestW = w + 1;
          }
          back[w] = bestV + RESTART;
          backSrc[w] = bestW;
          if (back[w] > score[row + bound(w)]) any = true;
        }
        if (!any) break;
      }
      // The free start: before the passage, anything heard costs nothing.
      score[row + bound(0)] = 0;
      op[row + bound(0)] = OP_START;
      src[row + bound(0)] = -1;
      for (let w = 0; w < N; w++) {
        if (sweep === 1 && back[w] > score[row + bound(w)]) {
          score[row + bound(w)] = back[w];
          op[row + bound(w)] = OP_RESTART;
          src[row + bound(w)] = bound(backSrc[w]);
        }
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

  // Walk back. A word may be read several times (the student went back): one record per reading.
  type Rec = {
    w: number;
    reading: number; // 0 = the last reading of the take, 1 = the one before it…
    form: number;
    heardIn: number;
    diffs: number;
    edits: Edit[];
    first: number;
    last: number;
    units: number[]; // indices in `heard` of the units inside the word
    missingFirst: boolean;
  };
  const recs = new Map<number, Rec>(); // key = reading * words.length + w
  const recOf = (w: number, reading: number, v: number): Rec => {
    const key = reading * words.length + w;
    let r = recs.get(key);
    if (!r) {
      r = {
        w,
        reading,
        form: v,
        heardIn: 0,
        diffs: 0,
        edits: [],
        first: -1,
        last: -1,
        units: [],
        missingFirst: false,
      };
      recs.set(key, r);
    }
    return r;
  };
  const skippedIn = words.map(() => false);
  const extraAt: number[] = [];
  let reading = 0;
  /** Readings up to this one (they are counted from the last) came after the end of the passage. */
  let afterEnd = -1;
  let node = best;
  let j = m;
  for (let guard = 0; guard < (m + 2) * K * 2; guard++) {
    const o = op[j * K + node];
    const from = src[j * K + node];
    if (o === OP_START || o === OP_NONE) break;
    if (o === OP_DIAG || o === OP_UP || o === OP_LEFT) {
      const p = where(node)!;
      const L = formLen[p.w][p.v];
      const f = words[p.w].forms[p.v];
      if (o === OP_UP && (p.u === 0 || p.u === L)) {
        extraAt.push(j - 1);
      } else {
        const r = recOf(p.w, reading, p.v);
        if (o !== OP_LEFT) {
          // Walking back: the first index met is the word's last one.
          if (r.last < 0) r.last = j - 1;
          r.first = j - 1;
          r.units.push(j - 1);
        }
        if (o === OP_DIAG) {
          r.heardIn++;
          if (f[p.u - 1] !== heard[j - 1]) {
            r.diffs++;
            r.edits.unshift({
              kind: 'sub',
              exp: f[p.u - 1],
              got: heard[j - 1],
              at: p.u - 1,
            });
          }
        } else if (o === OP_UP) {
          r.diffs++;
          r.edits.unshift({ kind: 'ins', got: heard[j - 1], at: p.u });
        } else {
          r.diffs++;
          r.edits.unshift({ kind: 'del', exp: f[p.u - 1], at: p.u - 1 });
          if (p.u === 1) r.missingFirst = true;
        }
      }
      if (o !== OP_LEFT) j--;
    } else if (o === OP_SKIP_OPEN || o === OP_SKIP_EXT) {
      skippedIn[node - N - 1] = true;
    } else if (o === OP_RESTART) {
      if (from === bound(words.length)) afterEnd = reading;
      reading++;
    }
    node = from;
  }

  // Two equal sounds meeting at a word junction («ٱلرَّحِيمْ | مَٰلِكِ») are heard as one:
  // a missing FIRST unit equal to the last unit of the word before is not a mistake.
  for (const r of recs.values()) {
    if (!r.missingFirst || r.w === 0) continue;
    const before = recs.get(r.reading * words.length + r.w - 1);
    if (!before) continue;
    const bf = words[r.w - 1].forms[before.form];
    if (bf[bf.length - 1] === words[r.w].forms[r.form][0]) {
      r.diffs--;
      r.edits = r.edits.filter((e) => !(e.kind === 'del' && e.at === 0));
    }
  }

  // Speech after the passage's end that is not its words: nobody's reading.
  /** Returns after the end that are plainly the passage's words, RETURN_WORDS of them or more: he read it again, and is judged on that. */
  const again = new Set<number>();
  for (let n = 0; n <= afterEnd; n++) {
    const of = [...recs.values()].filter((x) => x.reading === n);
    const said = of.reduce((s, x) => s + x.units.length, 0);
    const diffs = of.reduce((s, x) => s + x.diffs, 0);
    if (diffs <= said * AGAIN_DIFFS && of.length >= RETURN_WORDS) again.add(n);
    if (said && diffs <= said * RETURN_DIFFS) continue;
    // He stands at the end, not in the words this speech was laid on.
    if (n === 0) current = words.length;
    for (const x of of) {
      recs.delete(n * words.length + x.w);
      extraAt.push(...x.units);
    }
  }

  // The word in progress at the end of the take is not judged on that unfinished reading.
  const inProgress = best > 2 * N && nodeU[best] < formLen[nodeW[best]][nodeV[best]] ? nodeW[best] : -1;
  // Each word is judged on its last reading in which something of it was heard.
  const chosen: (Rec | null)[] = words.map(() => null);
  /** Does the later of two readings stand? After the passage's end only if it is better, or the passage plainly read again. */
  const better = (later: Rec, earlier: Rec) => later.reading > afterEnd || earlier.reading <= afterEnd || later.diffs < earlier.diffs || again.has(later.reading);
  for (const r of recs.values()) {
    if (r.heardIn === 0) continue;
    if (r.reading === 0 && r.w === inProgress) continue;
    const c = chosen[r.w];
    if (!c || (r.reading < c.reading ? better(r, c) : !better(c, r))) chosen[r.w] = r;
  }
  // What was heard in the readings not kept is extra speech (a repetition).
  for (const r of recs.values()) {
    if (chosen[r.w] !== r && !(r.reading === 0 && r.w === inProgress)) extraAt.push(...r.units);
  }
  extraAt.sort((a, b) => a - b);

  const diffs: [number, number][] = words.map((w) => [w.forms[0]?.length ?? 0, 0]);
  const form = words.map(() => -1);
  const edits: Edit[][] = words.map(() => []);
  const span: [number, number][] = words.map(() => [-1, -1]);
  let lastRead = -1;
  chosen.forEach((r, w) => {
    if (!r) return;
    lastRead = w;
    form[w] = r.form;
    diffs[w] = [formLen[w][r.form], r.diffs];
    edits[w] = r.edits;
    span[w] = [r.first, r.last];
  });

  const marks: WordMark[] = words.map((_, w) => {
    const r = chosen[w];
    if (!r) {
      if (w === current) return 'current';
      // Left out: a later word was read, or the student is past it.
      return w < current || w < lastRead ? 'skipped' : 'pending';
    }
    if (r.diffs === 0) return 'ok';
    // Another word: the consonants heard that do not belong to the word (changed or added) are
    // at least half as many as the word's own. Sounds merely missing are not "another word":
    // they may not have been heard, and the readout judges them.
    const f = words[w].forms[r.form];
    let cons = 0;
    for (const u of f) if (!isVowel(u)) cons++;
    let foreign = 0;
    for (const e of r.edits) if ((e.kind === 'sub' || e.kind === 'ins') && !isVowel(e.got)) foreign++;
    if (foreign > 0 && foreign * 2 >= Math.max(cons, 1)) return 'wrong';
    return 'slip';
  });
  const solid = words.map((_, w) => {
    const r = chosen[w];
    if (!r || (marks[w] !== 'ok' && marks[w] !== 'slip')) return false;
    if (r.diffs === 0) return true;
    let cons = 0;
    for (const u of words[w].forms[r.form]) if (!isVowel(u)) cons++;
    let foreign = 0;
    let lost = 0;
    for (const e of r.edits) {
      if ((e.kind === 'sub' || e.kind === 'ins') && !isVowel(e.got)) foreign++;
      if ((e.kind === 'sub' || e.kind === 'del') && !isVowel(e.exp)) lost++;
    }
    // A short word often loses one of its two consonants in good recitation: «هُم بِمؤمنين» hides its
    // mim, and the hamza of «إلى» is often not heard. One is enough, if nothing foreign is in it.
    if (cons <= 2) return foreign === 0 ? cons - lost >= 1 : lost === 0;
    return foreign <= SOLID_FOREIGN && cons - lost >= Math.ceil(cons * SOLID_SHARE);
  });
  return {
    current,
    marks,
    solid,
    diffs,
    form,
    extra: extraAt.length,
    edits,
    span,
    extraAt,
  };
}
