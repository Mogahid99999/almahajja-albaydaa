/** The order in which a passage is recited: what is repeated, and the silence left for the student to repeat it. */
import { suraOf, suraStart } from '../engine/quran';

export type Loop = 'none' | 'ayah' | 'passage';
export type Order = { a: number; b: number; from: number; loop: Loop; /** 0: until it is stopped. */ n: number; /** Silence after each ayah, in its own lengths. */ gap: number };
export type Sound = { k: 'ayah' | 'basmala' | 'gap'; g: number; /** Which repetition, from 1. */ at: number };

/** The reciter's basmala comes before the first ayah, except al-Fatihah's (it is an ayah there) and at-Tawbah's. */
export const opens = (g: number): boolean => {
  const s = suraOf(g);
  return s !== 0 && s !== 8 && suraStart(s) === g;
};

export function* sounds({ a, b, from, loop, n, gap }: Order): Generator<Sound> {
  const max = loop === 'none' ? 1 : n || Infinity;
  const rounds = loop === 'passage' ? max : 1;
  const times = loop === 'ayah' ? max : 1;
  for (let r = 1; r <= rounds; r++)
    for (let g = r === 1 ? from : a; g <= b; g++)
      for (let t = 1; t <= times; t++) {
        const at = loop === 'ayah' ? t : r;
        if (t === 1 && opens(g)) yield { k: 'basmala', g, at };
        yield { k: 'ayah', g, at };
        if (gap) yield { k: 'gap', g, at };
      }
}
