/**
 * Following a take as it is recited, for the session screen. Pure.
 *
 * `Follower` keeps `follow()` cheap on long passages: the aligner's cost grows with
 * (words in view × sounds heard), so words well behind the student are settled and dropped
 * from view, together with the sounds matched to them. What it returns is always a result
 * for the WHOLE passage, in the take's own indices.
 *
 * `step` turns each result into what the student sees. A word once read is shown and never
 * hidden again. A memorization slip (another word said, or a word left out) is marked, and the
 * phone vibrates. What happens then is the student's setting:
 *   - by default he may read on: what he reads appears, and the slipped words stay hidden and
 *     marked until he reads them or has them revealed — or, with `reveal`, appear at once in red;
 *   - with `hold`, words appear strictly in order: nothing after the slip appears until he reads
 *     it, and what he had said after it does not count — he reads on from the slip.
 * `again`: the phone vibrates again after each new attempt that did not read the word he is
 * stopped at; otherwise once per slipped word. An attempt is something said after a pause: what
 * he was still saying when the phone vibrated is the same mistake, not a new one.
 *
 * With `hold`, a word counts as left out only when a later word was said AFTER the word before
 * it, and after the last stop or reveal: what was said earlier is no proof once he has gone back.
 */
import { swallowed } from './tune';
import { follow, type Edit, type FollowMemo, type FollowResult, type FollowWord, type WordMark } from './follow';

/** Words kept in view behind the student before the view moves on, and where it moves to. */
const BEHIND_MAX = 80;
const BEHIND_KEEP = 40;
/** Words looked at ahead of the furthest word reached, and how many more come into view at a time. */
const AHEAD = 40;
const AHEAD_STEP = 20;

/** The first vowel of the model's vocabulary, and the long vowels beside their short ones. */
const FIRST_VOWEL = 31;
const LONG_VOWEL = 34;
const short = (t: number) => (t >= LONG_VOWEL && t < LONG_VOWEL + 3 ? t - 3 : t);
/**
 * What was said is roughly this word: at most half of its sounds lost or changed, most of its
 * consonants there in order, and not much more said than the word.
 */
export function near(forms: readonly (readonly number[])[], said: readonly number[]): boolean {
  const s = said.map(short);
  return forms.some((form) => {
    const f = form.map(short);
    if (!f.length || s.length < 2 || s.length > f.length * 2) return false;
    // Sounds before and after the word cost nothing.
    let d = new Array<number>(s.length + 1).fill(0);
    const cons = f.filter((t) => t < FIRST_VOWEL);
    let common = new Array<number>(s.length + 1).fill(0);
    for (let i = 1; i <= f.length; i++) {
      const e = [i];
      for (let j = 1; j <= s.length; j++) e.push(Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (f[i - 1] === s[j - 1] ? 0 : 1)));
      d = e;
    }
    for (const c of cons) {
      const e = [0];
      for (let j = 1; j <= s.length; j++) e.push(c === s[j - 1] ? common[j - 1] + 1 : Math.max(common[j], e[j - 1]));
      common = e;
    }
    const got = common[s.length];
    if (!got || Math.min(...d) * 2 > f.length) return false;
    // As in follow(): a short word may lose a consonant only when nothing foreign was said with it.
    if (cons.length <= 2) return got === cons.length || s.every((t) => t >= FIRST_VOWEL || cons.includes(t));
    return got >= Math.ceil(cons.length * 0.6);
  });
}

/**
 * What was heard is the end of this word and nothing else: every sound its own, in order, to its last
 * consonant. The engine often loses the beginning of a word said alone after a silence: «رَبُّكَ» was
 * heard «كَ», «ٱلرَّحۡمَٰنِ» «َمَان» (students' reports, 2026-12-26). 'part': all its own too, but its
 * last consonant has not come: he may still be saying it.
 */
export function tailOf(forms: readonly (readonly number[])[], said: readonly number[]): boolean | 'part' {
  const s = said.map(short);
  if (s.length < 2) return false;
  let part = false;
  const whole = forms.some((form) => {
    const f = form.map(short);
    const end = f.reduce((at, t, i) => (t < FIRST_VOWEL ? i : at), -1);
    let i = f.length - 1;
    let last = false;
    for (let j = s.length - 1; j >= 0; j--, i--) {
      while (i >= 0 && f[i] !== s[j]) i--;
      if (i < 0) return false;
      if (i === end) last = true;
    }
    part = true;
    return last;
  });
  return whole || (part && 'part');
}

/** Sounds at the end of what he says that must also be the passage's, and how much may differ. */
const BACK_TAIL = 6;
const BACK_DIFFS = 0.34;
/** What was said is found, near enough, within `text`: he is reading again what comes before the word he is stopped at. */
export function within(text: readonly number[], said: readonly number[]): boolean {
  const off = (s: readonly number[]): number => {
    let d = new Array<number>(text.length + 1).fill(0);
    s.forEach((t, i) => {
      const e = [i + 1];
      for (let j = 1; j <= text.length; j++) e.push(Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (short(text[j - 1]) === short(t) ? 0 : 1)));
      d = e;
    });
    return Math.min(...d) / s.length;
  };
  return said.length >= BACK_TAIL && off(said) <= BACK_DIFFS && off(said.slice(-BACK_TAIL)) <= BACK_DIFFS;
}
/** Words before the one he is stopped at that he may go back to. */
const BACK_WORDS = 25;

type Sized = { behindMax: number; behindKeep: number; ahead: number };

/**
 * The follower's result, and with `hold` what his last attempt was: roughly the word expected
 * (`near`), the end of it alone (`tail`; 'part': its beginning, so far), or the words before it read again (`back`).
 */
export type Heard = FollowResult & { near?: boolean; tail?: boolean | 'part'; back?: boolean };

export class Follower {
  private w0 = 0;
  private h0 = 0;
  private furthest = 0;
  private floor = 0;
  private last: FollowResult | null = null;
  private view: { w0: number; words: readonly FollowWord[]; memo: FollowMemo } | null = null;
  private readonly marks: WordMark[] = [];
  private readonly diffs: [number, number][] = [];
  private readonly solid: boolean[] = [];
  private readonly form: number[] = [];
  private readonly edits: Edit[][] = [];
  private readonly span: [number, number][] = [];
  private readonly extraAt: number[] = [];
  private readonly size: Sized;

  constructor(private readonly words: readonly (FollowWord & { ayah: number })[], size: Partial<Sized> = {}) {
    this.size = { behindMax: BEHIND_MAX, behindKeep: BEHIND_KEEP, ahead: AHEAD, ...size };
  }

  /**
   * `heard`: every sound of the take so far (it only grows, but its unsettled end may change).
   * `since` (with `hold`): the live state and when each sound was heard. What was heard before the
   * last stop or reveal proves nothing any more, so it leaves the view, with the words before the
   * one expected: a word said again after the stop is then matched to what he says now, not to
   * the same word said earlier — «وَمِن شَرِّ» comes three times in al-Falaq, and the third was
   * tied to the first (the owner's takes, 2026-12-25).
   */
  feed(heard: readonly number[], since?: { ms: readonly number[]; floor: number; next: number }): Heard {
    if (since && since.floor > this.floor && this.last) {
      const r = this.last;
      // Measured on six reciters: keeping a word or more before it in view made a word said alone pass less often.
      const to = Math.min(since.next, this.words.length);
      for (let k = this.w0; k < to; k++) {
        this.marks[k] = r.marks[k];
        this.diffs[k] = r.diffs[k];
        this.solid[k] = r.solid[k];
        this.form[k] = r.form[k];
        this.edits[k] = r.edits[k];
        this.span[k] = r.span[k];
      }
      for (const i of r.extraAt) if (i >= this.h0 && !this.extraAt.includes(i)) this.extraAt.push(i);
      this.w0 = Math.max(this.w0, to);
      this.floor = since.floor;
    }
    if (since && this.floor > 0) {
      let i = this.h0;
      while (i < heard.length && since.ms[i] < this.floor) i++;
      this.h0 = i;
    }
    // Words opened for him carry him past the last one he said: what is ahead is counted from where he is now.
    this.furthest = Math.max(this.furthest, this.w0);
    const { w0, h0, words } = this;
    if (this.view?.w0 !== w0) this.view = { w0, words: words.slice(w0), memo: {} };
    const ahead = Math.ceil((this.furthest - w0 + this.size.ahead) / AHEAD_STEP) * AHEAD_STEP;
    const r = follow(this.view.words, heard.slice(h0), { maxWord: ahead, memo: this.view.memo });
    const cur = w0 + r.current;
    this.furthest = Math.max(this.furthest, cur);
    const out = this.whole(r);
    this.last = out;
    if (cur - w0 > this.size.behindMax) this.moveOn(r, cur);
    if (!since || since.next >= words.length) return out;
    // His last attempt: what he said since the last stop, after his last pause.
    let i = heard.length;
    while (i > 0 && since.ms[i - 1] >= since.floor && (i === heard.length || since.ms[i] - since.ms[i - 1] < PAUSE_MS)) i--;
    const { forms } = words[since.next];
    const said = heard.slice(i);
    const text = words.slice(Math.max(0, since.next - BACK_WORDS), since.next).flatMap((w) => w.forms[0] ?? []);
    // A word drawn out or said haltingly comes in pieces: all he has said since the stop is looked at too.
    let j = heard.length;
    while (j > 0 && since.ms[j - 1] >= since.floor) j--;
    const all = heard.slice(j);
    return { ...out, near: near(forms, said), tail: tailOf(forms, said) === true || tailOf(forms, all), back: within(text, said) || within(text, all) };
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
      solid: at(this.solid, r.solid, false),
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
      this.solid[k] = r.solid[i];
      this.form[k] = r.form[i];
      this.edits[k] = r.edits[i];
      this.span[k] = r.span[i][0] < 0 ? r.span[i] : [r.span[i][0] + h0, r.span[i][1] + h0];
    }
    for (const i of r.extraAt) if (i < cut) this.extraAt.push(i + h0);
    this.w0 = at;
    this.h0 = h0 + cut;
  }
}

/** hidden: not read yet · shown: read · slip: a memorization slip not put right yet · missed: a slip shown in red · peeked: revealed on request. */
export type LiveWord = 'hidden' | 'shown' | 'slip' | 'missed' | 'peeked';
/** `reveal` (without `hold` only): a word left out is shown at once, in red, and nothing more is asked of it. */
export type LiveMode = { hold: boolean; again: boolean; reveal?: boolean; /** Tell of every new attempt at the word he is stopped at (`tried`), whether or not the phone vibrates for it. */ count?: boolean;
  /** From the dashboard (remote.ts). 1: a word only swallowed in fast reading is taken as read. 2: more of it may be lost, and a slip is believed one result later. */ lenient?: 0 | 1 | 2;
  /** Words of the passage that never stop him, whatever was heard. */ free?: ReadonlySet<number> };
export const EASY: LiveMode = { hold: false, again: false };
export type LiveState = {
  words: LiveWord[];
  /** The word expected now (words.length when all are read). */
  next: number;
  furthest: number;
  /** Every word that was slipped in or revealed: a memorization mistake of this take, whatever came after. */
  slips: Set<number>;
  /** The slip the student is stopped at, or null. */
  stuck: number | null;
  /** Words marked as a slip by the last result, and how many results in a row: a slip is believed once it is seen twice in a row. */
  maybe: Map<number, number>;
  /** The take's time (ms) of the last vibration or reveal: with `hold`, sounds heard before it show and prove nothing any more. */
  floor: number;
  /** The take's time of the last vibration. */
  rang: number;
  /** Words the app itself said aloud and still asks for (with `hold`), and how many times it said each. */
  given: Map<number, number>;
  /** With `hold`: the take's time at which each word read was read (the end of it). */
  shownAt: Map<number, number>;
};

export const startLive = (n: number): LiveState => ({ words: Array.from({ length: n }, () => 'hidden' as const), next: 0, furthest: 0, slips: new Set(), stuck: null, maybe: new Map(), floor: 0, rang: 0, given: new Map(), shownAt: new Map() });

/**
 * A new attempt at the word he is stopped at: sounds that begin after a pause of PAUSE_MS, judged
 * when he has been quiet for QUIET_MS after them (the take's clock runs REACT_MS ahead) or has
 * gone on for LONG_MS.
 */
const ATTEMPT_SOUNDS = 2;
/** Words before the one due that are looked at for a bad second reading. */
const REREAD = 3;
const PAUSE_MS = 450;
const QUIET_MS = 900;
const LONG_MS = 3000;
/** In the middle of the word asked for he may draw it out or take a breath: more quiet is waited for. */
const PART_MS = 1800;
/** The app says a word this many times at most: he has answered each time, and goes on with the word left red. */
const SAID_MOST = 2;

const waiting = (w: LiveWord) => w === 'hidden' || w === 'slip';
const settle = (s: Omit<LiveState, 'next' | 'stuck'>, hold: boolean, stuck: number | null): LiveState => {
  const first = s.words.findIndex(waiting);
  if (hold) {
    const at = first < 0 ? s.words.length : first;
    return { ...s, next: at, stuck: s.words[at] === 'slip' ? at : null };
  }
  const at = stuck !== null && s.words[stuck] === 'slip' ? stuck : s.words.indexOf('slip');
  let next = Math.min(s.furthest, s.words.length);
  while (next < s.words.length && s.words[next] !== 'hidden') next++;
  return { ...s, stuck: at < 0 ? null : at, next: at < 0 ? next : at };
};

/**
 * One more result of the follower. `ms`: when each sound of the take was heard; `now`: the
 * take's time now. `buzz`: the word to shake and vibrate for; null otherwise. `tried`: the word a
 * slip was just believed at, or that he has just tried again and not read; null otherwise.
 */
export function step(prev: LiveState, r: Heard, ms: readonly number[], mode: LiveMode = EASY, now: number = (ms[ms.length - 1] ?? -1) + 1): { state: LiveState; buzz: number | null; tried: number | null } {
  const words = prev.words.slice();
  const slips = new Set(prev.slips);
  const maybe = new Map<number, number>();
  const n = words.length;
  const from = (j: number) => r.span[j]?.[0] ?? -1;
  const at = (i: number) => ms[i] ?? Infinity;
  /** Word j was said, all of it, since the last stop or reveal. */
  const fresh = (j: number) => from(j) >= 0 && at(from(j)) >= prev.floor;
  // «slip» of the follower is a vowel or a letter: not judged while reciting.
  const read = (j: number) => (r.marks[j] === 'ok' || r.marks[j] === 'slip') && r.solid[j] !== false && (!mode.hold || fresh(j));
  /**
   * A word the app has said aloud is already counted against him, and he answers it as he would a
   * teacher: he repeats it — and the first sound after a silence is often not heard — or he goes
   * on from the word after it. Either lets him pass; asking for a clean repeat only stops him again
   * and again (testers' reports, 2026-12-25: up to seven promptings of one word).
   */
  const roughly = (j: number) => fresh(j) && r.diffs[j] !== undefined && r.diffs[j][0] > 0 && r.diffs[j][1] * 2 <= r.diffs[j][0];
  // His voice fell before the word's last sound was heard: the follower waits for the rest of it, and
  // he waits for the app. Once he is quiet, what he said is weighed as it is (Honor X7c, 2026-12-25:
  // «وَٱدۡعُواْ» said five times).
  const quiet = now - (ms[ms.length - 1] ?? now) >= QUIET_MS;
  const passed = (j: number) => prev.given.has(j) && (roughly(j) || (j + 1 < n && read(j + 1)) || (j === prev.next && quiet && (r.near === true || r.tail === true)));
  let buzz: number | null = null;
  let floor = prev.floor;
  const shownAt = new Map(prev.shownAt);
  const free = (k: number) => mode.free?.has(k) === true;
  /** Said, with some of its sounds lost: weighed once he has gone on past it, or is quiet — not while he is still saying it. */
  const gone = (k: number) => (quiet || r.span.some(([i], j) => j > k && i >= 0 && at(i) >= at(r.span[k][1]))) && swallowed(r, k, mode.lenient);
  const slip = (k: number) => {
    const seen = (prev.maybe.get(k) ?? 0) + 1;
    if (seen < (mode.lenient === 2 ? 3 : 2)) return void maybe.set(k, seen);
    words[k] = mode.reveal && !mode.hold ? 'missed' : 'slip';
    if (!slips.has(k) && buzz === null) {
      buzz = k;
      floor = Math.max(floor, now);
    }
    slips.add(k);
  };
  if (mode.hold) {
    let k = prev.next;
    for (; k < n; k++) {
      if (!waiting(words[k])) continue;
      if (read(k) || (fresh(k) && gone(k))) {
        words[k] = 'shown';
        shownAt.set(k, at(r.span[k][1]));
      }
      // Not read cleanly, but passed: it stays red.
      else if (passed(k)) {
        words[k] = 'missed';
        // That same rough reading is not held against the word after it.
        shownAt.set(k, ms[ms.length - 1] ?? now);
      }
      else break;
    }
    if (k < n && words[k] === 'hidden') {
      // Left out: a later word was said after the last word read before this one, and after the last stop.
      let after = prev.floor;
      for (let j = k - 1; j >= 0; j--)
        if ((r.span[j]?.[1] ?? -1) >= 0) {
          after = Math.max(after, at(r.span[j][1]));
          break;
        }
      let flag = r.marks[k] === 'wrong' && fresh(k);
      // Another word said where this one is due is often heard as a word he has already read,
      // read again badly («فالمدبرات أمرا» as «فالزاجرات زجرا», the owner's take of 2026-12-25): going
      // back is no mistake, but a word he had read and now is not itself is not going back.
      // A word passed without being heard in full (`missed`) he may well say again, and be heard no better.
      for (let j = k - 1; j >= 0 && j >= k - REREAD && !flag; j--) flag = !waiting(words[j]) && words[j] !== 'missed' && r.marks[j] === 'wrong' && fresh(j) && at(from(j)) > (shownAt.get(j) ?? -1);
      for (let j = k + 1; j < n && !flag; j++) flag = from(j) >= 0 && r.marks[j] !== 'skipped' && at(from(j)) > after;
      if (flag && free(k)) {
        words[k] = 'shown';
        shownAt.set(k, ms[ms.length - 1] ?? now);
      } else if (flag) slip(k);
    }
  } else {
    for (let k = 0; k < n; k++) {
      const m = r.marks[k];
      if (m === 'ok' || m === 'slip') {
        if (waiting(words[k])) words[k] = 'shown';
      } else if ((m === 'wrong' || m === 'skipped') && words[k] === 'hidden') {
        if (free(k) || gone(k)) words[k] = 'shown';
        else slip(k);
      }
    }
  }
  const furthest = Math.max(prev.furthest, r.current);
  let state = settle({ words, slips, maybe, furthest, floor, rang: prev.rang, given: prev.given, shownAt }, mode.hold, buzz ?? prev.stuck);
  // Still stopped at the same word: he has spoken again since the last vibration, and it is not that word he is in the middle of.
  let tried: number | null = buzz;
  const last = ms[ms.length - 1] ?? -1;
  if (buzz === null && (mode.again || mode.count) && state.stuck !== null && state.stuck === prev.stuck) {
    let i = ms.length;
    while (i > 0 && ms[i - 1] >= prev.rang) i--;
    // The first sound since the last vibration that begins after a pause.
    let from = -1;
    for (let j = i; j < ms.length && from < 0; j++) if (j === 0 || ms[j] - ms[j - 1] >= PAUSE_MS) from = j;
    // Going back to read up to the word is no attempt at it that failed: the app would speak over him.
    if (from >= 0 && !r.back && ms.length - from >= ATTEMPT_SOUNDS && (now - last >= (r.tail === 'part' ? PART_MS : QUIET_MS) || last - ms[from] >= LONG_MS)) {
      if (mode.hold && quiet && (prev.given.get(state.stuck) ?? 0) >= SAID_MOST) {
        words[state.stuck] = 'missed';
        shownAt.set(state.stuck, last);
        state = settle({ words, slips, maybe, furthest, floor: Math.max(floor, last + 1), rang: last + 1, given: prev.given, shownAt }, true, null);
      } else {
        tried = state.stuck;
        if (mode.again) buzz = state.stuck;
      }
    }
  }
  // What he says next is weighed from the last sound heard, not from the clock: he may answer at once.
  return { state: tried === null ? state : { ...state, rang: last + 1 }, buzz, tried };
}

/** The student asked to see these words: shown muted, and counted as a memorization mistake. */
export function peek(prev: LiveState, ks: readonly number[], now: number, mode: LiveMode = EASY): LiveState {
  const words = prev.words.slice();
  const slips = new Set(prev.slips);
  for (const k of ks) {
    if (words[k] === 'shown' || words[k] === 'peeked' || words[k] === 'missed') continue;
    words[k] = 'peeked';
    slips.add(k);
  }
  return settle({ words, slips, maybe: new Map(), furthest: prev.furthest, floor: Math.max(prev.floor, now), rang: prev.rang, given: prev.given, shownAt: prev.shownAt }, mode.hold, prev.stuck);
}

/**
 * The app said these words aloud and still asks for them (with `hold`): they stay hidden, marked,
 * and counted as memorization mistakes. With no words: only what was heard until `now` is set aside.
 */
export function blame(prev: LiveState, ks: readonly number[], now: number, mode: LiveMode = EASY): LiveState {
  const words = prev.words.slice();
  const slips = new Set(prev.slips);
  const given = new Map(prev.given);
  for (const k of ks) {
    if (!waiting(words[k])) continue;
    words[k] = 'slip';
    slips.add(k);
    given.set(k, (given.get(k) ?? 0) + 1);
  }
  return settle({ words, slips, maybe: new Map(), furthest: prev.furthest, floor: Math.max(prev.floor, now), rang: Math.max(prev.rang, now), given, shownAt: prev.shownAt }, mode.hold, ks[0] ?? prev.stuck);
}

/** He says he read it right: the word is shown and not held against him. What was heard until `now` is set aside. */
export function accept(prev: LiveState, k: number, now: number, mode: LiveMode = EASY): LiveState {
  if (!waiting(prev.words[k])) return prev;
  const words = prev.words.slice();
  words[k] = 'shown';
  const slips = new Set(prev.slips);
  slips.delete(k);
  return settle({ words, slips, maybe: new Map(), furthest: Math.max(prev.furthest, k + 1), floor: Math.max(prev.floor, now), rang: Math.max(prev.rang, now), given: prev.given, shownAt: new Map(prev.shownAt).set(k, now) }, mode.hold, null);
}
