import type { WordRef } from './wordMask';

/**
 * The ten printed lines (of 8,820) where the Madinah font cuts words otherwise
 * than the approved text: page → [line, place]. At that place one piece holds two
 * words («بعدما»; the «۞» with its word), or two pieces hold one («لو» «ما»).
 * Checked by eye against the page fonts, 2026-12-17; listed by
 * scripts/hifz/list-line-exceptions.mjs.
 */
export const EXCEPTIONS: Record<number, readonly [line: number, at: number]> = {
  27: [15, 0],
  156: [6, 5],
  254: [6, 7],
  262: [8, 4],
  264: [14, 0],
  336: [14, 7],
  378: [12, 3],
  441: [10, 6],
  443: [12, 6],
  526: [14, 3],
};

/**
 * Which words each printed piece stands for; null for an ayah number. A line
 * that does not match and is not known stands for itself whole, every piece.
 */
export function wordsOfPieces(page: number, line: number, refs: readonly (WordRef | null)[], pieces: number): (readonly WordRef[] | null)[] {
  const single = refs.map((r) => (r ? [r] : null));
  if (refs.length === pieces) return single;
  const x = EXCEPTIONS[page];
  if (x?.[0] === line && Math.abs(refs.length - pieces) === 1) {
    const at = x[1];
    return pieces < refs.length
      ? [...single.slice(0, at), [...(single[at] ?? []), ...(single[at + 1] ?? [])], ...single.slice(at + 2)]
      : [...single.slice(0, at + 1), ...single.slice(at)];
  }
  const whole = refs.filter((r) => r !== null);
  return Array.from({ length: pieces }, () => whole);
}
