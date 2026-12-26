/**
 * The استعاذة in its forms, and the basmala where it is not an ayah of the passage: said before
 * or in the middle of a recitation, they are no part of it and no mistake. Their sounds are taken
 * out of what was heard before anything is followed or judged. Pure.
 *
 * They begin a take, or follow a pause, or follow one another. While what is being said may still
 * be one of them it is held back; once it is not, it is given on as it was.
 */
import type { FollowWord } from './follow';

type Said = { id: number; firstMs: number; lastMs: number };

// The engine's units, in its order from 2; the vowels from 31.
const LETTERS = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهوي';
const VOWELS: Record<string, number> = { a: 31, i: 32, u: 33, A: 34, I: 35, U: 36 };
const units = (s: string): number[] => [...s.replace(/ /g, '')].map((c) => VOWELS[c] ?? LETTERS.indexOf(c) + 2);

// The last two: its beginning not heard («ذُمِلَاهِ مِنَ ٱلشَّيۡطَانِ», a student's report of 2026-12-26, who was then stopped at «بِسۡمِ»).
const SEEK = ['ءaعUذu', 'aعUذu', 'عUذu', 'Uذu', 'ذu', 'ءaستaعIذu', 'نaستaعIذu'];
const NAMED = ['', 'لعaظIمi', 'سaمIعiلعaلIمi', 'لعaظIمi سaمIعiلعaلIمi', 'سaمIعiلعaلIمi لعaظIمi', 'لعaظIمi وaبiوaجهiهi لكaرIمi وaسuلطAنiهi لقaدIمi'];
const FROM = 'مiنa شaيطAنi رaجIم';
// «أعوذ بالله السميع العليم» is one by itself too; «أعوذ بالله» alone is also words of the Quran (2:67).
const ISTIADHA = SEEK.flatMap((s) => NAMED.map((n) => units(`${s}بiلAهi${n}${FROM}`)));
const SHORT = SEEK.flatMap((s) => NAMED.slice(1).map((n) => units(`${s}بiلAهi${n}`)));
/** What may follow it at once: «إنه هو السميع العليم», «من همزه ونفخه ونفثه», or its own rest after a breath. */
const AFTER = [FROM, 'ءiنaهU هuوa سaمIعuلعaلIم', 'ءiنaلAهa هuوa سaمIعuلعaلIم', 'مiنهaمزiهI وaنaفخiهI وaنaفثiهI'].map(units);
const BASMALA = [units('بiسمiلAهi رaحمAنi رaحIم'), units('iسمiلAهi رaحمAنi رaحIم')];

const PAUSE_MS = 450;
/** Silence after which nothing more is waited for. */
const QUIET_MS = 1500;
/** «أعوذ بالله» at the least: said and left there, it is dropped as well. */
const PART = 9;
/** Sounds lost or changed that still leave it the same formula. */
const LOSS = 0.28;
/** The short form must be closer: it is also the beginning of the longer ones. */
const SHORT_LOSS = 0.15;

/** For each length j of `said`: the differences between all of `f` and said[0..j); and the least between any beginning of `f` and all of `said`. */
function compare(f: readonly number[], said: readonly number[]): { whole: number[]; begun: number } {
  let row = Array.from({ length: said.length + 1 }, (_, j) => j);
  let begun = row[said.length];
  for (let i = 1; i <= f.length; i++) {
    const cur = [i];
    for (let j = 1; j <= said.length; j++) cur.push(Math.min(row[j] + 1, cur[j - 1] + 1, row[j - 1] + (f[i - 1] === said[j - 1] ? 0 : 1)));
    row = cur;
    begun = Math.min(begun, row[said.length]);
  }
  return { whole: row, begun };
}

/** hold: may yet be a formula · a number: this many sounds were one · null: it is not. */
function weigh(formulas: readonly (readonly number[])[], said: readonly number[], over: boolean, part: boolean): 'hold' | number | null {
  const n = said.length;
  let hold = false;
  let best = Infinity;
  let end = 0;
  for (const f of formulas) {
    const { whole, begun } = compare(f, said.slice(0, Math.ceil(f.length * 1.4)));
    whole.forEach((d, j) => {
      if (d <= f.length * (SHORT.includes(f as number[]) ? SHORT_LOSS : LOSS) && d / f.length < best) {
        best = d / f.length;
        end = j;
      }
    });
    if (begun <= (n < 3 || (n === 3 && f[0] !== said[0]) ? 0 : Math.max(1, Math.floor(n * LOSS)))) hold = true;
  }
  if (end && (end < n || over)) return hold && !over && end >= n - 1 ? 'hold' : end;
  if (!hold && !end) return null;
  if (!over) return 'hold';
  return part && n >= PART ? n : null;
}

export class Opening<T extends Said> {
  private at = 0;
  private since = -1;
  /** Where the last of them ended. */
  private ended = -9;
  private readonly gone: [number, number][] = [];
  private readonly basmala: boolean;
  private readonly part: boolean;

  constructor(words: readonly FollowWord[]) {
    const has = (u: number[]) => words.some((w) => w.forms.some((f) => f.length <= u.length + 2 && f.join().includes(u.join())));
    // An ayah of the passage (1:1, 27:30): then it is recited, and judged.
    this.basmala = !has(units('بiسم'));
    // «أعوذ» in the passage: only a whole استعاذة is taken for one.
    this.part = !has(units('عUذ'));
  }

  /** The sounds of the recitation itself. `heard`: every sound of the take so far; `now`: the take's time; `done`: the take has ended. */
  pass(heard: readonly T[], now: number, done = false): T[] {
    this.at = Math.min(this.at, heard.length);
    let to = heard.length;
    while (this.at < heard.length) {
      const i = this.at;
      if (i === 0 || heard[i].firstMs - heard[i - 1].lastMs >= PAUSE_MS) this.since = i;
      // A stray sound or two may come before it.
      const chained = i - this.ended <= 2;
      if (chained || i - this.since <= 2) {
        const formulas = [...ISTIADHA, ...SHORT, ...(chained ? AFTER : []), ...(this.basmala ? BASMALA : [])];
        const over = done || now - heard[heard.length - 1].lastMs >= QUIET_MS;
        const w = weigh(formulas, heard.slice(i, i + 90).map((t) => t.id), over, this.part);
        if (w === 'hold') {
          to = i;
          break;
        }
        if (w !== null) {
          this.gone.push([i, i + w]);
          this.at = i + w;
          this.ended = this.at;
          continue;
        }
      }
      this.at++;
    }
    return heard.filter((_, k) => k < to && !this.gone.some(([a, b]) => k >= a && k < b));
  }
}
