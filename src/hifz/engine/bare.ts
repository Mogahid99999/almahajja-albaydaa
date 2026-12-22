/** The approved text without its vowels, to look things up in. Never shown. */
import { lettersOf } from './similar';

export type Bare = {
  text: readonly string[];
  /** Every ayah, letters only, one space between words: «\nword word\nword …\n». */
  all: string;
  /** Where each ayah begins in `all`. */
  start: readonly number[];
};
let last: Bare | null = null;
/** Worked out once and kept. */
export function bareOf(text: readonly string[]): Bare {
  if (last?.text === text) return last;
  const all = `\n${text.join('\n')}\n`.replace(/[أإآٱ]/g, 'ا').replace(/[^ء-غف-ي \n]+/g, '').replace(/ {2,}/g, ' ').replace(/ ?\n ?/g, '\n');
  const start: number[] = [];
  for (let i = 0; start.length < text.length; i = all.indexOf('\n', i + 1)) start.push(i + 1);
  return (last = { text, all, start });
}
export const wordsOf = (b: Bare, g: number): string[] => b.text[g].split(' ');
export const bareAyah = (b: Bare, g: number): string => b.all.slice(b.start[g], g + 1 < b.start.length ? b.start[g + 1] - 1 : -1);
/** Words `from`–`to` (both included), counted as they are in the text. */
export const bareWords = (b: Bare, g: number, from = 0, to = Infinity): string =>
  wordsOf(b, g).slice(from, to + 1).map(lettersOf).filter(Boolean).join(' ');

const edge = (c: string | undefined) => c === ' ' || c === '\n' || c === undefined;
/** Where whole words `phrase` are found, up to `max` places. A line break in it is the end of an ayah. */
export function find(b: Bare, phrase: string, max = Infinity): number[] {
  const out: number[] = [];
  if (!phrase) return out;
  for (let i = b.all.indexOf(phrase); i >= 0 && out.length < max; i = b.all.indexOf(phrase, i + 1))
    if (edge(b.all[i - 1]) && edge(b.all[i + phrase.length])) out.push(i);
  return out;
}
export const isOnce = (b: Bare, phrase: string): boolean => find(b, phrase, 2).length === 1;
/** The ayah and the word (counted in the text) at a place in `all`. */
export function placeAt(b: Bare, i: number): { g: number; w: number } {
  let lo = 0;
  let hi = b.start.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (b.start[m] <= i) lo = m;
    else hi = m - 1;
  }
  let nth = b.all.slice(b.start[lo], i).split(' ').length - 1;
  const W = wordsOf(b, lo);
  let w = 0;
  for (; w < W.length; w++) if (lettersOf(W[w]) && nth-- === 0) break;
  return { g: lo, w };
}
