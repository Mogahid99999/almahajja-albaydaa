/**
 * What each word of the page looks like during a session, kept OUTSIDE React:
 * a word subscribes to its own state only, so revealing one word redraws that
 * word and nothing else (TRD 7). A word is two numbers: the ayah (global index)
 * and its position in the approved text of that ayah.
 */
/**
 * «said»: the ayah the reciter is at. Seen only over a plain word, and never a state of the word itself.
 * While the app listens (smart تسميع): «next» is the hidden word expected now, «shake» the same word
 * just after a slip, «peeked» a word the student asked to see. In the review after it: «red»,
 * «orange», «blue» for the kinds of notes, «faint» for what was not read.
 */
export type WordLook = 'plain' | 'hidden' | 'stumble' | 'outside' | 'said' | 'next' | 'shake' | 'peeked' | 'red' | 'orange' | 'blue' | 'faint';
/** Looks in which the word is not shown. */
export const isHiddenLook = (l: WordLook): boolean => l === 'hidden' || l === 'next' || l === 'shake';
export type WordRef = readonly [g: number, w: number];
type Rule = (g: number, w: number) => WordLook;

const keyOf = (g: number, w: number) => g * 1000 + w; // the longest ayah has 128 words
const PLAIN: Rule = () => 'plain';

export class WordMask {
  private rule: Rule;
  private changed = new Map<number, WordLook>();
  private listeners = new Map<number, Set<() => void>>();

  constructor(rule: Rule = PLAIN) {
    this.rule = rule;
  }

  get = (g: number, w: number): WordLook => this.changed.get(keyOf(g, w)) ?? this.rule(g, w);

  set(words: readonly WordRef[], look: WordLook): void {
    const hit: number[] = [];
    for (const [g, w] of words) {
      if (this.get(g, w) === look) continue;
      this.changed.set(keyOf(g, w), look);
      hit.push(keyOf(g, w));
    }
    this.notify(hit);
  }

  /** A new rule for every word (another hiding level); single changes are dropped. */
  reset(rule: Rule = PLAIN): void {
    this.rule = rule;
    this.changed.clear();
    this.notify([...this.listeners.keys()]);
  }

  /** The ayah being recited, or null. */
  said: number | null = null;
  setSaid(g: number | null): void {
    if (g === this.said) return;
    const was = this.said;
    this.said = g;
    this.notify([...this.listeners.keys()].filter((k) => { const at = Math.floor(k / 1000); return at === was || at === g; }));
  }

  subscribe(words: readonly WordRef[], fn: () => void): () => void {
    for (const [g, w] of words) {
      const k = keyOf(g, w);
      const set = this.listeners.get(k) ?? new Set();
      set.add(fn);
      this.listeners.set(k, set);
    }
    return () => {
      for (const [g, w] of words) {
        const k = keyOf(g, w);
        const set = this.listeners.get(k);
        set?.delete(fn);
        if (set?.size === 0) this.listeners.delete(k);
      }
    };
  }

  private notify(keys: number[]): void {
    const fns = new Set<() => void>();
    for (const k of keys) this.listeners.get(k)?.forEach((fn) => fns.add(fn));
    fns.forEach((fn) => fn());
  }
}

/**
 * The look of one drawn piece. Usually one word; on the few printed lines whose
 * pieces do not match the approved text one to one, every piece stands for the
 * whole line, and is hidden if any of it is.
 */
export function lookOf(mask: WordMask, words: readonly WordRef[]): WordLook {
  let out: WordLook = 'plain';
  let hidden: WordLook | null = null;
  for (const [g, w] of words) {
    const look = mask.get(g, w);
    if (look === 'hidden') return 'hidden';
    if (isHiddenLook(look)) hidden = hidden === 'shake' ? hidden : look;
    else if (look !== 'plain' && out !== 'stumble') out = look;
  }
  if (hidden) return hidden;
  return out === 'plain' && mask.said !== null && words.some(([g]) => g === mask.said) ? 'said' : out;
}
