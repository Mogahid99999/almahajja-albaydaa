/**
 * Words written with the same letters and other vowels. The other vocalizations
 * offered are always words that really stand in the Quran, each with its own
 * place; none is put together here.
 */
const STOPS = /[ۖ-۞۩]/;
/** Marks that come from the neighbouring words, not from the word itself. */
const JOINED = /^[^ّ]ّ|[ٓۥۦۧ]$/;
/** Fit to stand alone beside others: no sign of stopping, nothing left of the word before or after. */
export const isClean = (w: string): boolean => !STOPS.test(w) && !JOINED.test(w);

const VOWELS = /[ً-ِْ-۪ۭٗٞۡۢۤ۬ۜ]/g;
/** The letters with what the mushaf writes on the line: two words are only compared when these are one. */
export const skeleton = (w: string): string => w.replace(VOWELS, '').replace(/[ّٓۥۦ]/g, '');

const CLASS: Record<string, string> = { 'ً': 'F', 'ٗ': 'F', 'ٌ': 'D', 'ٞ': 'D', 'ٍ': 'K', 'ٖ': 'K', 'َ': 'f', 'ُ': 'd', 'ِ': 'k', 'ّ': '2' };
const DOUBLE: Record<string, string> = { f: 'F', d: 'D', k: 'K' };
/** The vowels alone, letter by letter. A rest, written or not, is the same; so are the shapes of one tanwin. */
export function vowelsOf(w: string): string[] {
  const out: string[] = [];
  for (const c of w) {
    const v = CLASS[c];
    const i = out.length - 1;
    if (v) out[i] = v === '2' ? `2${out[i]}` : out[i] + v;
    // A small mim (or noon) after a vowel is a tanwin before ب; over a ن it is a rest.
    else if ((c === 'ۢ' || c === 'ۭ') && /[fdk]$/.test(out[i])) out[i] = out[i].slice(0, -1) + DOUBLE[out[i].slice(-1)];
    else if (/[ء-غف-يٱٰ]/.test(c)) out.push('');
  }
  return out;
}
export const vowelKey = (w: string): string => vowelsOf(w).join('.');
/** How far apart: 0 the same · 1 only the last letter · 2 inside the word. */
export function apart(a: string, b: string): 0 | 1 | 2 {
  const [x, y] = [vowelsOf(a), vowelsOf(b)];
  const L = x.map((v, i) => v !== y[i]);
  return !L.some(Boolean) ? 0 : L.slice(0, -1).some(Boolean) ? 2 : 1;
}
/** Told apart by more than a last vowel that comes or goes with the next word («هُمۡ» and «هُمُ»). */
export function distinct(a: string, b: string): boolean {
  const d = apart(a, b);
  return d === 2 || (d === 1 && !!vowelsOf(a).at(-1) && !!vowelsOf(b).at(-1));
}
