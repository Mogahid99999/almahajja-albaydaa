/**
 * Searching the approved text. A bare copy is compared; what is shown is always
 * the text itself. Port of the prototype's find() (f.js).
 */
import { AYAH_COUNT } from './quran';

const bare = (w: string): string =>
  w
    .replace(/ۧ/g, 'ي')
    .replace(/ۨ/g, 'ن')
    .replace(/ٰ/g, '~')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^ا-ي~]|ـ/g, '');

type Bare = { s: string; at: [pos: number, word: number][] };
let cache: { text: readonly string[]; list: Bare[] } | null = null;
function bareText(text: readonly string[]): Bare[] {
  if (cache?.text === text) return cache.list;
  const list = text.map((t) => {
    let s = '';
    const at: [number, number][] = [];
    t.split(' ').forEach((w, i) => {
      const b = bare(w);
      if (!b) return;
      at.push([s.length, i]);
      s += b;
    });
    return { s, at };
  });
  cache = { text, list };
  return list;
}

/** A pattern that accepts the mushaf's spelling: dropped alif, waw and ya read as alif, hamzas. */
function pattern(q: string, loose: boolean): RegExp | null {
  let o = '';
  let p = '';
  const words = q
    .replace(/ٱ/g, 'ا')
    .replace(/[^ء-ي ]|ـ/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  for (const w of words)
    [...w].forEach((c, i) => {
      const end = i === w.length - 1;
      let x = c;
      if ('اأإآٱ'.includes(c)) x = loose || (c === 'أ' && i) ? '(?:ا|[وي]?~)?' : '(?:ا|[وي]?~)';
      else if (c === 'ؤ') x = '[واي]?';
      else if (c === 'ئ') x = '[يوا]?';
      else if (c === 'ء') x = '';
      else if (c === 'ى') x = '[يا]';
      else if (c === 'ة' || (c === 'ه' && end)) x = '[هت]';
      if (c === p && 'لوي'.includes(c)) x += '?';
      o += x + (x ? '~?' : '');
      p = c;
    });
  return o ? new RegExp(o) : null;
}
/** How many letters were really typed. */
export const letterCount = (q: string): number => q.replace(/ٱ/g, 'ا').replace(/[^ء-ي]|ـ/g, '').length;

/** Ayah, and the first and last word found in it. */
export type TextHit = { g: number; x: number; y: number };
export function findText(text: readonly string[], q: string, a = 0, b = AYAH_COUNT - 1): TextHit[] {
  const list = bareText(text);
  for (const loose of [false, true]) {
    const re = pattern(q, loose);
    if (!re) return [];
    const starts: TextHit[] = [];
    const within: TextHit[] = [];
    for (let g = a; g <= b; g++) {
      const c = list[g];
      const first = re.exec(c.s);
      if (!first) continue;
      let hit: [number, number] | null = null;
      for (let m: RegExpExecArray | null = first, off = 0; m; m = re.exec(c.s.slice(off))) {
        const i = off + m.index;
        if (c.at.some((x) => x[0] === i)) {
          hit = [i, m[0].length];
          break;
        }
        off = i + 1;
      }
      const [i, n] = hit ?? [first.index, first[0].length];
      const wordAt = (k: number) => c.at.filter((x) => x[0] <= k).pop()?.[1] ?? 0;
      (hit ? starts : within).push({ g, x: wordAt(i), y: wordAt(i + Math.max(1, n) - 1) });
    }
    // What starts at a word before what falls inside one.
    if (starts.length || within.length) return [...starts, ...within];
  }
  return [];
}
