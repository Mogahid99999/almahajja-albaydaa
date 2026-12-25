/**
 * The dashboard's settings applied to a finished take (the live side is in live.ts): words the
 * app must not speak of, kinds of notes turned off, and words swallowed in fast reading. Pure.
 */
import type { FollowResult } from './follow';
import type { Verdict } from './judge';
import type { Remote } from './remote';

/** At most this share of a word's sounds may be lost, with nothing foreign said, per degree of leniency. */
const LOSS = [0, 0.45, 0.55] as const;
/**
 * The word was said, only some of its sounds were not heard («وإذا» heard «ـِذا» in fast reading):
 * another word in its place always brings a sound that is not its own.
 */
export function swallowed(r: Pick<FollowResult, 'edits' | 'diffs'>, k: number, lenient: number | undefined): boolean {
  const most = LOSS[lenient ?? 0] ?? 0;
  const e = r.edits[k];
  const d = r.diffs[k];
  return most > 0 && !!e?.length && !!d && d[0] > 0 && e.every((x) => x.kind === 'del') && d[1] <= d[0] * most;
}

/** The places in this passage of the words the app must not stop at. */
export function freeOf(words: readonly { g: number; w: number }[], skip: Remote['skip']): ReadonlySet<number> {
  if (!skip.length) return new Set();
  const at = new Set(skip.map(([g, w]) => g * 1000 + w));
  return new Set(words.flatMap((x, k) => (at.has(x.g * 1000 + x.w) ? [k] : [])));
}

export function tune(v: Verdict, r: FollowResult, how: Pick<Remote, 'letters' | 'madd' | 'lenient'>, free: ReadonlySet<number>): Verdict {
  const out: Verdict = { marks: v.marks.slice(), edits: v.edits.slice(), tajweed: v.tajweed.slice() };
  v.marks.forEach((m, k) => {
    const clear = () => {
      out.marks[k] = 'ok';
      out.edits[k] = [];
      out.tajweed[k] = [];
    };
    if (free.has(k)) {
      if (m === 'wrong' || m === 'skipped' || m === 'slip' || m === 'tajweed') clear();
      return;
    }
    if (m === 'wrong' && swallowed(r, k, how.lenient)) return clear();
    if (!how.madd && out.tajweed[k].length) {
      out.tajweed[k] = out.tajweed[k].filter((t) => t.kind !== 'madd');
      if (m === 'tajweed' && !out.tajweed[k].length) out.marks[k] = 'ok';
    }
    if (!how.letters && m === 'slip') {
      out.edits[k] = [];
      out.marks[k] = out.tajweed[k].length ? 'tajweed' : 'ok';
    }
  });
  return out;
}
