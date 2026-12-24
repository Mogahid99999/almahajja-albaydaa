/**
 * Following a take as it is recited, for the session screen. Pure.
 *
 * `Follower` keeps `follow()` cheap on long passages: the aligner's cost grows with
 * (words in view × sounds heard), so words well behind the student are settled and dropped
 * from view, together with the sounds matched to them. What it returns is always a result
 * for the WHOLE passage, in the take's own indices.
 *
 * `step` turns each result into what the student sees: a word once read is shown and never
 * hidden again; a memorization slip (another word said, or a word left out) stops him there.
 */
import { follow, type Edit, type FollowResult, type FollowWord, type WordMark } from './follow';

/** Words kept in view behind the student before the view moves on, and where it moves to. */
const BEHIND_MAX = 80;
const BEHIND_KEEP = 40;
/** Words looked at ahead of the furthest word reached. */
const AHEAD = 40;

type Sized = { behindMax: number; behindKeep: number; ahead: number };

export class Follower {
  private w0 = 0;
  private h0 = 0;
  private furthest = 0;
  private readonly marks: WordMark[] = [];
  private readonly diffs: [number, number][] = [];
  private readonly form: number[] = [];
  private readonly edits: Edit[][] = [];
  private readonly span: [number, number][] = [];
  private readonly extraAt: number[] = [];
  private readonly size: Sized;

  constructor(private readonly words: readonly (FollowWord & { ayah: number })[], size: Partial<Sized> = {}) {
    this.size = { behindMax: BEHIND_MAX, behindKeep: BEHIND_KEEP, ahead: AHEAD, ...size };
  }

  /** `heard`: every sound of the take so far (it only grows, but its unsettled end may change). */
  feed(heard: readonly number[]): FollowResult {
    const { w0, h0, words } = this;
    const view = words.slice(w0);
    const r = follow(view, heard.slice(h0), { maxWord: this.furthest - w0 + this.size.ahead });
    const cur = w0 + r.current;
    this.furthest = Math.max(this.furthest, cur);
    const out = this.whole(r);
    if (cur - w0 > this.size.behindMax) this.moveOn(r, cur);
    return out;
  }

  /** The settled words, then the view, then what was not reached. */
  private whole(r: FollowResult): FollowResult {
    const { w0, h0, words } = this;
    const n = words.length;
    const at = <T,>(kept: readonly T[], now: readonly T[], none: T): T[] =>
      Array.from({ length: n }, (_, k) => (k < w0 ? kept[k] : now[k - w0] ?? none));
    return {
      current: w0 + r.current,
      marks: at<WordMark>(this.marks, r.marks, 'pending'),
      diffs: at<[number, number]>(this.diffs, r.diffs, [0, 0]),
      form: at(this.form, r.form, -1),
      edits: at<Edit[]>(this.edits, r.edits, []),
      span: at<[number, number]>(this.span, r.span.map(([a, b]): [number, number] => (a < 0 ? [a, b] : [a + h0, b + h0])), [-1, -1]),
      extraAt: [...this.extraAt, ...r.extraAt.map((i) => i + h0)],
      extra: this.extraAt.length + r.extraAt.length,
    };
  }

  /** Settles the words before a well-read word some way behind the student: an ayah's first word if there is one. */
  private moveOn(r: FollowResult, cur: number): void {
    const { w0, h0, words } = this;
    const read = (k: number) => r.span[k - w0]?.[0] >= 0 && (r.marks[k - w0] === 'ok' || r.marks[k - w0] === 'slip');
    const from = Math.max(w0 + 1, cur - this.size.behindKeep);
    const to = cur - Math.min(10, this.size.behindKeep >> 1);
    let at = -1;
    for (let k = from; k <= to && at < 0; k++) if (words[k].ayah !== words[k - 1].ayah && read(k)) at = k;
    for (let k = from; k <= to && at < 0; k++) if (read(k)) at = k;
    if (at < 0) return;
    const cut = r.span[at - w0][0];
    for (let k = w0; k < at; k++) {
      const i = k - w0;
      this.marks[k] = r.marks[i];
      this.diffs[k] = r.diffs[i];
      this.form[k] = r.form[i];
      this.edits[k] = r.edits[i];
      this.span[k] = r.span[i][0] < 0 ? r.span[i] : [r.span[i][0] + h0, r.span[i][1] + h0];
    }
    for (const i of r.extraAt) if (i < cut) this.extraAt.push(i + h0);
    this.w0 = at;
    this.h0 = h0 + cut;
  }
}

/** hidden: not read yet · shown: read · slip: a memorization slip not put right yet · peeked: revealed on request. */
export type LiveWord = 'hidden' | 'shown' | 'slip' | 'peeked';
export type LiveState = {
  words: LiveWord[];
  /** The word expected now (words.length when all are read). */
  next: number;
  furthest: number;
  /** Every word that was slipped in or revealed: a memorization mistake of this take, whatever came after. */
  slips: Set<number>;
  /** The slip the student is stopped at, or null. */
  stuck: number | null;
  /** Words marked as a slip by the last result only: a slip is believed once it is seen twice in a row. */
  maybe: Set<number>;
};

export const startLive = (n: number): LiveState => ({ words: Array.from({ length: n }, () => 'hidden' as const), next: 0, furthest: 0, slips: new Set(), stuck: null, maybe: new Set() });

const firstHidden = (words: readonly LiveWord[], from: number): number => {
  let k = from;
  while (k < words.length && words[k] !== 'hidden') k++;
  return k;
};
const settle = (s: Omit<LiveState, 'next' | 'stuck'>, stuck: number | null): LiveState => {
  const at = stuck !== null && s.words[stuck] === 'slip' ? stuck : s.words.indexOf('slip');
  return { ...s, stuck: at < 0 ? null : at, next: at < 0 ? firstHidden(s.words, Math.min(s.furthest, s.words.length)) : at };
};

/**
 * One more result of the follower. `buzz`: the word to shake and vibrate for, once per slipped
 * word (the first, when several words were left out at once); null otherwise.
 */
export function step(prev: LiveState, r: FollowResult): { state: LiveState; buzz: number | null } {
  const words = prev.words.slice();
  const slips = new Set(prev.slips);
  const maybe = new Set<number>();
  let buzz: number | null = null;
  for (let k = 0; k < words.length; k++) {
    const m = r.marks[k];
    if (m === 'ok' || m === 'slip') {
      // «slip» of the follower is a vowel or a letter: not judged while reciting.
      if (words[k] === 'hidden' || words[k] === 'slip') words[k] = 'shown';
    } else if ((m === 'wrong' || m === 'skipped') && words[k] === 'hidden') {
      if (prev.maybe.has(k)) {
        words[k] = 'slip';
        if (!slips.has(k)) buzz ??= k;
        slips.add(k);
      } else maybe.add(k);
    }
  }
  const furthest = Math.max(prev.furthest, r.current);
  return { state: settle({ words, slips, maybe, furthest }, buzz ?? prev.stuck), buzz };
}

/** The student asked to see word k: shown muted, and counted as a memorization mistake. */
export function peek(prev: LiveState, ks: readonly number[]): LiveState {
  const words = prev.words.slice();
  const slips = new Set(prev.slips);
  for (const k of ks) {
    if (words[k] === 'shown' || words[k] === 'peeked') continue;
    words[k] = 'peeked';
    slips.add(k);
  }
  return settle({ ...prev, words, slips }, prev.stuck);
}
