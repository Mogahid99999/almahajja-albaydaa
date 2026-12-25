/** How the three kinds of notes are drawn outside the page: colour, and the word in the mushaf's own letters. */
import type { TextStyle } from 'react-native';

import { HAFS_FAMILY } from '@/components/mushaf/MushafPage';
import type { WordLook, WordRef } from '@/hifz/wordMask';
import { TASMEE_COLOR, TASMEE_SOFT } from '@/tasmee/colors';
import type { PassageWord } from '@/tasmee/engine';
import type { LiveState } from '@/tasmee/live';
import { kindsOf, type NoteKind } from '@/tasmee/results';
import type { TakeResult } from '@/tasmee/useListen';

export const KIND_LOOK = { hifz: 'red', letters: 'orange', madd: 'blue' } as const;
export const inkOf = (k: NoteKind): string => TASMEE_COLOR[KIND_LOOK[k]];
export const softOf = (k: NoteKind): string => TASMEE_SOFT[KIND_LOOK[k]];
/** Room above and below for the marks, and at the sides for what Android would clip. */
export const quranWord = (size: number): TextStyle => ({ fontFamily: HAFS_FAMILY, fontSize: size, lineHeight: size * 1.9, paddingHorizontal: 6, textAlign: 'center' });

/** The page in the review: each word in the colour of its note; what was not read is faint. */
export function reviewRule(t: TakeResult, a: number, b: number): (g: number, w: number) => WordLook {
  const kinds = kindsOf(t);
  const rank: Partial<Record<WordLook, number>> = { red: 3, orange: 2, blue: 1 };
  const by = new Map<number, WordLook>();
  t.words.forEach((w, k) => {
    const kind = kinds[k];
    const look: WordLook = kind ? KIND_LOOK[kind] : k >= t.read ? 'faint' : 'plain';
    const key = w.g * 1000 + w.w;
    // The opening letters are several words of the take and one of the page: the strongest note shows.
    if ((rank[look] ?? 0) >= (rank[by.get(key) ?? 'plain'] ?? 0)) by.set(key, look);
  });
  return (g, w) => (g < a || g > b ? 'outside' : by.get(g * 1000 + w) ?? 'plain');
}

/** While the app listens: the look of every word of the page that changed, by look. */
export function liveLooks(words: readonly PassageWord[], live: LiveState): Map<WordLook, WordRef[]> {
  const by = new Map<WordLook, WordRef[]>();
  const put = (look: WordLook, ref: WordRef) => void (by.get(look)?.push(ref) ?? by.set(look, [ref]));
  for (let i = 0; i < words.length; ) {
    let j = i;
    while (j + 1 < words.length && words[j + 1].g === words[i].g && words[j + 1].w === words[i].w) j++;
    const states = live.words.slice(i, j + 1);
    const look: WordLook = states.includes('slip') ? 'shake' : states.includes('hidden') ? (live.next >= i && live.next <= j ? 'next' : 'hidden') : states.includes('missed') ? 'red' : states.includes('peeked') ? 'peeked' : 'plain';
    put(look, [words[i].g, words[i].w]);
    // Marks of the page that are not recited appear with their word.
    if (look === 'plain' || look === 'peeked' || look === 'red') for (const r of words[i].also ?? []) put('plain', r);
    i = j + 1;
  }
  return by;
}
