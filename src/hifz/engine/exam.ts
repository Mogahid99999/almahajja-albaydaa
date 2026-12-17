/**
 * The Quran exams: questions made on the phone from the approved text. A question
 * is numbers only (ayah, word, sura): what is shown is always read from the text,
 * so no Quran text is written, stored or sent, and an old exam can be opened
 * again whatever lists were changed since.
 *
 * Every question offers three choices, all real, of which one is right. When that
 * cannot be had at a place, there is no question there.
 */
import { bareAyah, bareOf, bareWords, find, isOnce, placeAt, wordsOf, type Bare } from './bare';
import { AYAH_COUNT, suraOf, suraStart } from './quran';
import { has, size, type Segs } from './segs';
import { lettersOf, question, type Pair } from './similar';
import { distinct, isClean, skeleton, apart } from './vowels';

/** What the student chooses among. */
export const TYPES = ['next', 'cpl', 'mt', 'sura', 'vow', 'ord'] as const;
export type ExamType = (typeof TYPES)[number];
/** Their shapes; «mt» has three. The order is written in stored exams: only ever add at the end. */
export const SHAPES = ['next', 'cpl', 'mtc', 'mts', 'mtd', 'sura', 'vow', 'ord'] as const;
export type Shape = (typeof SHAPES)[number];
export const typeOf = (k: Shape): ExamType => (k === 'mtc' || k === 'mts' || k === 'mtd' ? 'mt' : k);
export type Level = 1 | 2 | 3;
export type Difficulty = 'grow' | Level;

/** A word's place as one number. */
export const at = (g: number, w: number): number => g * 512 + w;
export const ayahAt = (n: number): number => n >> 9;
export const wordAt = (n: number): number => n & 511;

/**
 *        g            x                        y                o: the choices
 * next   ayah shown   how many before it       —                ayat, one of which follows
 * cpl    ayah         first word shown         the word asked   word places to go on from
 * mtc    ayah         the one resembling it    the word asked   word places to go on from
 * mts    ayah         the one resembling it    1: show the      suras
 *                                              ayah before too
 * mtd    ayah         the one resembling it    how many words   — (words are touched)
 * sura   first ayah   how many ayat            —                suras
 * vow    ayah         the word                 —                word places
 * ord    sura         1 after it · −1 before   —                suras
 */
export type Question = { k: Shape; g: number; x: number; y: number; o: number[]; /** Index of the right one. */ a: number };
/** Two questions about the same thing. */
export const keyOf = (q: Question): string =>
  typeOf(q.k) === 'mt' ? `mt${Math.min(q.g, q.x)}-${Math.max(q.g, q.x)}` : q.k === 'ord' ? `ord${q.g}/${q.x}` : `${q.k}${q.g}${q.k === 'vow' ? `/${q.x}` : ''}`;
/** Where it is in the mushaf; of two suras, the first ayah of the one asked about. */
export const placeOf = (q: Question): number => (q.k === 'ord' ? suraStart(q.o[q.a]) : q.g);

export type Data = { pairs: readonly Pair[]; vowels: readonly (readonly number[])[] };
type Random = () => number;
export function shuffled<T>(list: readonly T[], random: Random): T[] {
  const L = [...list];
  for (let i = L.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [L[i], L[j]] = [L[j], L[i]];
  }
  return L;
}
const below = (n: number, random: Random): number => Math.floor(random() * n);
const last = (b: Bare, g: number): number => wordsOf(b, g).length - 1;

// ── How much of an ayah is shown as a choice ──
const CHOICE_WORDS = 7;
/** The last word shown of the beginning of an ayah. */
export const openingEnd = (text: readonly string[], g: number): number => {
  const W = text[g].split(' ');
  const n = W.length - 1;
  return n <= CHOICE_WORDS + 1 ? n : CHOICE_WORDS - 1 + (W[0] === '۞' ? 1 : 0);
};
/** The last word shown of a continuation from word `w`: to the end, or five words when more than six are left. */
export const goingOnEnd = (text: readonly string[], n: number): number => {
  const end = text[ayahAt(n)].split(' ').length - 1;
  return end - wordAt(n) < 6 ? end : wordAt(n) + 4;
};
/** The first word shown of a long ayah: its end is what leads to the next. */
export const TAIL_WORDS = 18;
export const tailStart = (text: readonly string[], g: number): number => Math.max(0, text[g].split(' ').length - TAIL_WORDS);
/** The words around a missing one. */
export function around(text: readonly string[], g: number, w: number): [number, number] {
  const n = text[g].split(' ').length - 1;
  return n <= 22 ? [0, n] : [Math.max(0, w - 11), Math.min(n, w + 7)];
}
/** None of them is another, nor its beginning. */
const allApart = (L: readonly string[]): boolean => L.every((x, i) => !!x && L.every((y, j) => i === j || !`${y} `.startsWith(`${x} `)));

type Ctx = { b: Bare; d: Data; random: Random; lv: Level; scope: Segs };
const made = (c: Ctx, k: Shape, g: number, x: number, y: number, right: number, wrong: readonly number[]): Question | null => {
  if (wrong.length !== 2) return null;
  const o = shuffled([right, ...wrong], c.random);
  return { k, g, x, y, o, a: o.indexOf(right) };
};
/** The first two that can stand beside the right one and each other. */
function two(L: Iterable<number>, right: number, words: (n: number) => string, ok: (n: number) => boolean = () => true): number[] {
  const out: number[] = [];
  const said = [words(right)];
  for (const n of L) {
    if (n === right || out.includes(n) || !ok(n)) continue;
    const t = words(n);
    if (!allApart([...said, t])) continue;
    said.push(t);
    if (out.push(n) === 2) break;
  }
  return out;
}
/** Ayat a student may confuse with `g` at this level, the best first; then any. */
function* near(c: Ctx, g: number, like: string): Generator<number> {
  const s = suraOf(g);
  const [a, z] = [suraStart(s), suraStart(s + 1) - 1];
  if (c.lv === 3) {
    yield* shuffled(c.d.pairs.filter((p) => p.includes(g)).map((p) => (p[0] === g ? p[1] : p[0])), c.random);
    yield* shuffled(find(c.b, like, 60).map((i) => placeAt(c.b, i).g).filter((x) => x !== g), c.random);
  }
  if (c.lv >= 2) {
    const r = c.lv === 3 ? 6 : 25;
    yield* shuffled(Array.from({ length: 2 * r + 1 }, (_, i) => g - r + i).filter((x) => x >= a && x <= z), c.random);
  }
  for (let i = 0; i < 60; i++) {
    const x = below(AYAH_COUNT, c.random);
    if (c.lv > 1 || suraOf(x) !== s) yield x;
  }
}
const firstTwo = (b: Bare, g: number) => bareAyah(b, g).split(' ').slice(0, 2).join(' ');

// ── One question of each shape, or null ──
function next(c: Ctx, g: number): Question | null {
  if (g + 1 >= suraStart(suraOf(g) + 1)) return null;
  const { b } = c;
  const first = suraStart(suraOf(g));
  // What is shown must be found once: otherwise something else may follow it too.
  const shown = (x: number) => {
    const before = Array.from({ length: x }, (_, i) => bareAyah(b, g - x + i));
    return [...before, bareWords(b, g, x ? 0 : tailStart(b.text, g))].join('\n');
  };
  let x = c.lv === 1 && g > first && last(b, g) < 12 ? 1 : 0;
  while (x < 3 && g - x >= first && (shown(x).length < 10 || !isOnce(b, shown(x)))) x++;
  if (x > 2 || g - x < first) return null;
  const say = (n: number) => bareWords(b, n, 0, openingEnd(b.text, n));
  return made(c, 'next', g, x, 0, g + 1, two(near(c, g + 1, firstTwo(b, g + 1)), g + 1, say, (n) => n < g - x || n > g));
}
/** A word, and not one that carries the end of the word before it (a doubled first letter): that would give it away. */
const startsAlone = (b: Bare, n: number): boolean => {
  const w = wordsOf(b, ayahAt(n))[wordAt(n)];
  return !!lettersOf(w) && w[1] !== '\u0651';
};
function complete(c: Ctx, g: number): Question | null {
  const { b } = c;
  const W = wordsOf(b, g).map(lettersOf);
  const n = W.length - 1;
  if (W.filter(Boolean).length < 5) return null;
  // Sometimes the end of the ayah, sometimes further inside a long one.
  const w = c.random() < 0.6 || n < 10 ? n - 1 - below(Math.min(4, n - 3), c.random) : 4 + below(n - 8, c.random);
  if (w < 2 || !startsAlone(b, at(g, w))) return null;
  let s = Math.max(0, w - 12);
  while (s > 0 && !isOnce(b, bareWords(b, g, s, w - 1))) s = Math.max(0, s - 6);
  if (!isOnce(b, bareWords(b, g, s, w - 1))) return null;
  const right = at(g, w);
  const say = (x: number) => bareWords(b, ayahAt(x), wordAt(x), goingOnEnd(b.text, x));
  const left = goingOnEnd(b.text, right) - w;
  const rest = function* (): Generator<number> {
    if (c.lv === 3) {
      // Places where the same words go on differently.
      for (const many of [2, 1]) {
        const led = W.slice(0, w).filter(Boolean).slice(-many).join(' ');
        yield* shuffled(find(b, led, 80), c.random).flatMap((i) => {
          const p = placeAt(b, i + led.length + 1);
          return b.all[i + led.length] === ' ' ? [at(p.g, p.w)] : [];
        });
      }
    }
    // The end of another ayah, about as long.
    for (const x of near(c, g, '')) if (last(b, x) - left > 0) yield at(x, last(b, x) - left);
  };
  const found = two(rest(), right, say, (x) => ayahAt(x) !== g && goingOnEnd(b.text, x) > wordAt(x) && startsAlone(b, x));
  return made(c, 'cpl', g, s, w, right, found);
}
function whichSura(c: Ctx, g: number): Question | null {
  const { b } = c;
  const s = suraOf(g);
  const end = suraStart(s + 1);
  let n = 1;
  const t = () => Array.from({ length: n }, (_, i) => bareAyah(b, g + i)).join('\n');
  while (n < 4 && g + n <= end && (t().split(/[ \n]/).length < (c.lv === 1 ? 8 : 5) || !isOnce(b, t()))) n++;
  if (n > 3 || g + n > end || !isOnce(b, t())) return null;
  return made(c, 'sura', g, n, 0, s, suras(c, s, [s]));
}
function suras(c: Ctx, s: number, not: readonly number[]): number[] {
  const all = Array.from({ length: 114 }, (_, i) => i).filter((x) => !not.includes(x));
  const far = (x: number) => Math.abs(x - s);
  const L = all.filter((x) => (c.lv === 1 ? far(x) > 12 : c.lv === 2 ? far(x) <= 12 : far(x) <= 4));
  return shuffled(L, c.random).slice(0, 2);
}
function order(c: Ctx, s: number): Question | null {
  const x = s === 0 ? 1 : s === 113 ? -1 : c.random() < 0.6 ? 1 : -1;
  return made(c, 'ord', s, x, 0, s + x, suras(c, s + x, [s, s + x]));
}
const groups = new WeakMap<readonly unknown[], Map<string, readonly number[]>>();
/** The other vocalizations of these letters found in the Quran. */
function formsOf(c: Ctx, w: string): readonly number[] {
  let m = groups.get(c.d.vowels);
  if (!m) {
    m = new Map(c.d.vowels.map((L) => [skeleton(wordsOf(c.b, ayahAt(L[0]))[wordAt(L[0])]), L]));
    groups.set(c.d.vowels, m);
  }
  return m.get(skeleton(w)) ?? [];
}
function vowels(c: Ctx, g: number): Question | null {
  const W = wordsOf(c.b, g);
  if (W.length < 4) return null;
  const word = (n: number) => wordsOf(c.b, ayahAt(n))[wordAt(n)];
  for (const w of shuffled(W.map((_, i) => i), c.random)) {
    if (!isClean(W[w])) continue;
    const L = formsOf(c, W[w]).filter((n) => distinct(word(n), W[w]));
    if (L.length < 2) continue;
    // Easier when the words differ inside, harder when only their last letter does.
    const inside = (n: number) => apart(word(n), W[w]) === 2;
    const turn = shuffled(L, c.random).sort((a, b) => (c.lv === 1 ? Number(inside(b)) - Number(inside(a)) : c.lv === 3 ? Number(inside(a)) - Number(inside(b)) : 0));
    const [one] = turn;
    const other = turn.find((n) => n !== one && distinct(word(n), word(one)));
    if (other === undefined || (c.lv === 1 && !inside(one))) continue;
    return made(c, 'vow', g, w, 0, at(g, w), [one, other]);
  }
  return null;
}
/** The three ways to ask about two ayat that resemble each other. */
function similar(c: Ctx, p: Pair, shapes: readonly Shape[]): Question | null {
  const { b } = c;
  const text = b.text;
  const mine = ([0, 1] as const).filter((k) => has(c.scope, p[k]));
  const k = mine.length === 1 ? mine[0] : c.random() < 0.5 ? 0 : 1;
  const g = p[k];
  const o = p[1 - k];
  for (const shape of shuffled(shapes, c.random)) {
    if (shape === 'mtd') {
      const q = question(text, p, 'dif', k);
      if (q?.ty === 'dif') return { k: 'mtd', g, x: o, y: q.n, o: [], a: 0 };
    } else if (shape === 'mts') {
      const q = question(text, p, 'sur', k, c.random);
      if (q?.ty !== 'sur') continue;
      const s = suraOf(g);
      // Inside a longer ayah of another choice these words are there too.
      const inside = (x: number) => find(b, bareAyah(b, g)).some((i) => { const h = placeAt(b, i).g; return suraOf(h) === x && bareAyah(b, h) !== bareAyah(b, g); });
      const third = q.choices.find((x) => x !== s && x !== suraOf(o) && !inside(x));
      if (third !== undefined && !inside(suraOf(o))) return made(c, 'mts', g, o, q.same ? 1 : 0, s, [suraOf(o), third]);
    } else {
      const q = question(text, p, 'cpl', k, c.random);
      if (q?.ty !== 'cpl') continue;
      const led = bareWords(b, g, 0, q.i - 1);
      const right = at(g, q.i);
      const say = (n: number) => bareWords(b, ayahAt(n), wordAt(n), fourWords(text, n));
      const rest = function* () {
        yield at(o, q.i);
        yield* shuffled(find(b, led.split(' ').slice(-2).join(' '), 80), c.random).map((i) => placeAt(b, i + led.split(' ').slice(-2).join(' ').length + 1)).map((x) => at(x.g, x.w));
        for (const x of near({ ...c, lv: 2 }, g, '')) if (last(b, x) > 6) yield at(x, last(b, x) - 3);
      };
      const found = two(rest(), right, say, (n) => ayahAt(n) !== g && !!lettersOf(wordsOf(b, ayahAt(n))[wordAt(n)] ?? ''));
      if (found[0] === at(o, q.i)) return made(c, 'mtc', g, o, q.i, right, found);
    }
  }
  return null;
}
/** How much of a going-on is shown among similar ayat. */
export const fourWords = (text: readonly string[], n: number): number => Math.min(text[ayahAt(n)].split(' ').length - 1, wordAt(n) + 3);

// ── An exam ──
export type ExamAsk = {
  text: readonly string[];
  data: Data;
  scope: Segs;
  types: readonly ExamType[];
  level: Difficulty;
  n: number;
  /** Touching the different words: only where similar ayat are trained on their own. */
  touch?: boolean;
  /** Ayat to come back to: up to half the questions are taken from them, first to last. */
  first?: readonly number[];
  /** Only these pairs, for «saved» and for the mistakes in similar ayat. */
  pairs?: readonly Pair[];
  /** Asked lately: avoided while anything else is left. */
  recent?: ReadonlySet<string>;
  random?: Random;
};
/** Starts easy and grows: three parts in ten, then four, then three. */
export const levelAt = (d: Difficulty, i: number, n: number): Level => (d !== 'grow' ? d : i < n * 0.3 ? 1 : i < n * 0.7 ? 2 : 3);

function* ayatOf(scope: Segs, random: Random): Generator<number> {
  const n = size(scope);
  const nth = (i: number) => {
    for (const [a, b] of scope) {
      if (i <= b - a) return a + i;
      i -= b - a + 1;
    }
    return scope[0][0];
  };
  if (n > 600) for (let i = 0; i < 150; i++) yield nth(below(n, random));
  else yield* shuffled(Array.from({ length: n }, (_, i) => nth(i)), random);
}

/**
 * Up to `n` questions, none twice; fewer when the scope holds no more. Types take
 * turns, and a type that has run out leaves its turn to the others.
 */
export function buildExam(x: ExamAsk): Question[] {
  const random = x.random ?? Math.random;
  const b = bareOf(x.text);
  if (!x.scope.length) return [];
  const pool = x.pairs ?? x.data.pairs.filter((p) => has(x.scope, p[0]) || has(x.scope, p[1]));
  const inScope = Array.from({ length: 114 }, (_, s) => s).filter((s) => x.scope.some(([a, z]) => a < suraStart(s + 1) && z >= suraStart(s)));
  const out: Question[] = [];
  const keys = new Set<string>();
  const ayat = new Set<number>();
  const used = new Map<ExamType, number>(shuffled(x.types, random).map((t) => [t, 0]));
  const focus = [...(x.first ?? [])];
  const shapes: Shape[] = x.touch ? ['mtd', 'mtc', 'mts'] : ['mtc', 'mts'];

  const tryOne = (ty: ExamType, lv: Level, fresh: boolean, from?: number): Question | null => {
    const c: Ctx = { b, d: x.data, random, lv, scope: x.scope };
    const take = (q: Question | null): q is Question =>
      !!q && !keys.has(keyOf(q)) && (!fresh || !x.recent?.has(keyOf(q))) && (q.k === 'ord' || !ayat.has(q.g));
    if (ty === 'mt') {
      for (const p of shuffled(from === undefined ? pool : pool.filter((y) => y.includes(from)), random)) {
        if (keys.has(`mt${p[0]}-${p[1]}`)) continue;
        const q = similar(c, p, shapes);
        if (take(q)) return q;
      }
      return null;
    }
    if (ty === 'ord') {
      for (const s of from === undefined ? shuffled(inScope, random) : [suraOf(from)]) {
        const q = order(c, s);
        if (take(q)) return q;
      }
      return null;
    }
    const make = { next, cpl: complete, sura: whichSura, vow: vowels }[ty];
    for (const g of from === undefined ? ayatOf(x.scope, random) : [from]) {
      if (ayat.has(g)) continue;
      const q = make(c, g);
      if (take(q)) return q;
    }
    return null;
  };
  const turn = () => [...used.entries()].sort((p, q) => p[1] - q[1]).map(([t]) => t);
  const add = (q: Question) => {
    const t = typeOf(q.k);
    out.push(q);
    keys.add(keyOf(q));
    if (q.k !== 'ord') ayat.add(q.g);
    used.set(t, (used.get(t) ?? 0) + 1);
  };

  for (let i = 0; i < x.n && used.size; i++) {
    const lv = levelAt(x.level, i, x.n);
    let q: Question | null = null;
    // Every other question looks at what needs strengthening.
    while (!q && i % 2 === 0 && focus.length) {
      const g = focus.shift()!;
      // Suras in order say nothing about one ayah.
      for (const t of turn()) if (t !== 'ord' && (q = tryOne(t, lv, false, g))) break;
    }
    for (const fresh of q ? [] : [true, false]) {
      // Similar ayat are never easy: later, unless nothing else was asked for.
      for (const t of turn()) if (!(t === 'mt' && lv === 1 && used.size > 1) && (q = tryOne(t, lv, fresh))) break;
      if (q) break;
    }
    // Nothing at this level: take what another level gives rather than stop short.
    if (!q) {
      for (const t of turn()) {
        for (const other of [1, 2, 3] as const) if (other !== lv && (q = tryOne(t, other, false))) break;
        if (q) break;
        used.delete(t);
      }
    }
    if (!q) break;
    add(q);
  }
  return out;
}
/** The same question with its choices in another order. */
export function reshuffle(q: Question, random: Random = Math.random): Question {
  const right = q.o[q.a];
  const o = shuffled(q.o, random);
  return { ...q, o, a: q.o.length ? o.indexOf(right) : 0 };
}
