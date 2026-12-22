/** The order in which a passage is recited: what is repeated, and the silence left for the student to repeat it. */
import { suraOf, suraStart } from '../engine/quran';

export type Loop = 'none' | 'ayah' | 'passage';
export type Order = {
  a: number;
  b: number;
  from: number;
  loop: Loop;
  /** 0: until it is stopped. */
  n: number;
  /** Silence after each ayah, in its own lengths. */
  gap: number;
  /** Ayat the reciter joined to the one after them with no pause: heard as one, never begun or left between. */
  join?: ReadonlySet<number>;
};
export type Sound = { k: 'ayah' | 'basmala' | 'gap'; g: number; /** Which repetition, from 1. */ at: number; /** A gap: the last ayah of what it follows. */ to?: number };

/** The reciter's basmala comes before the first ayah, except al-Fatihah's (it is an ayah there) and at-Tawbah's. */
export const opens = (g: number): boolean => {
  const s = suraOf(g);
  return s !== 0 && s !== 8 && suraStart(s) === g;
};

/** The ayat heard as one with g: [first, last]. A cut where the reciter did not stop would take a letter from one of them. */
export function unitOf(g: number, join?: ReadonlySet<number>): [number, number] {
  let s = g;
  let e = g;
  while (join?.has(s - 1)) s--;
  while (join?.has(e)) e++;
  return [s, e];
}

export function* sounds({ a, b, from, loop, n, gap, join }: Order): Generator<Sound> {
  const max = loop === 'none' ? 1 : n || Infinity;
  const rounds = loop === 'passage' ? max : 1;
  const times = loop === 'ayah' ? max : 1;
  const end = unitOf(b, join)[1];
  for (let r = 1; r <= rounds; r++)
    for (let u = unitOf(r === 1 ? from : a, join)[0]; u <= end; ) {
      const [s, e] = unitOf(u, join);
      for (let t = 1; t <= times; t++) {
        const at = loop === 'ayah' ? t : r;
        for (let g = s; g <= e; g++) {
          if (t === 1 && opens(g)) yield { k: 'basmala', g, at };
          yield { k: 'ayah', g, at };
        }
        if (gap) yield { k: 'gap', g: s, at, to: e };
      }
      u = e + 1;
    }
}
