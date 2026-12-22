/** Quran text outside the mushaf page: always the approved text, word by word. */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { AyahNumber, FLEX_BASE, FLEX_ROW_GAP_EM, HAFS_FAMILY, hafsWord, INK, MARK, NBSP_EM, ROOM_HAFS, Word, WordBox, type SessionWords } from '@/components/mushaf/MushafPage';
import { Txt } from '@/components/ui';
import { loadQuranText } from '@/mushaf/text';

import { firstWords, ar, nOf } from '../model/words';
import { C } from './kit';

/** The text is needed on nearly every screen: read it as the module opens. */
export const useWarmText = () => useEffect(() => void loadQuranText().catch(() => {}), []);

export type Look = 'mark' | 'picked';
/** Words of one ayah, from `from` to `to` (both included). `lead`/`tail`: «…» where the ayah goes on. */
export function AyahWords({ text, g, from = 0, to, size = 20, look, onWord, lead, tail, center, quiet, gap }: {
  text: readonly string[]; g: number; from?: number; to?: number; size?: number; look?: (w: number) => Look | undefined; onWord?: (w: number) => void; lead?: boolean; tail?: boolean; center?: boolean; /** Inside a row that says what it is itself. */ quiet?: boolean; /** The word left out: its place is shown empty. */ gap?: number;
}) {
  const all = text[g].split(' ');
  const shown = all.slice(from, to === undefined ? undefined : to + 1);
  return (
    <View
      accessible={!onWord && !quiet}
      accessibilityElementsHidden={quiet}
      importantForAccessibility={quiet ? 'no-hide-descendants' : 'auto'}
      accessibilityLabel={onWord || quiet ? undefined : shown.map((w, i) => (from + i === gap ? 'كلمة ناقصة' : w)).join(' ')}
      style={[s.words, { columnGap: size * NBSP_EM * 1.2, rowGap: size * FLEX_ROW_GAP_EM }, center && { justifyContent: 'center' }]}
    >
      {lead ? <Dots /> : null}
      {shown.map((w, i) => {
        const at = from + i;
        if (at === gap) return <View key={at} style={[s.gap, { width: size * 2.6, height: size * 1.5 }]} />;
        const l = look?.(at);
        const style = l === 'mark' ? s.mark : l === 'picked' ? s.picked : undefined;
        const word = { size, family: HAFS_FAMILY, color: INK, room: ROOM_HAFS, children: w };
        return onWord ? (
          <WordBox key={at} {...word} onPress={() => onWord(at)} hitSlop={6} role="button" label={w} selected={l === 'picked'} style={[s.tap, style]} />
        ) : (
          <WordBox key={at} {...word} style={style} />
        );
      })}
      {tail ? <Dots /> : null}
    </View>
  );
}
const Dots = () => <Txt size={15} color={C.textMuted}>…</Txt>;
/** The first words of an ayah; «…» when it goes on. */
export function Opening({ text, g, n = 6, size = 19, quiet = true }: { text: readonly string[] | null; g: number; n?: number; size?: number; quiet?: boolean }) {
  if (!text) return null;
  const count = firstWords(text, g, n).split(' ').length;
  return <AyahWords text={text} g={g} to={count - 1} size={size} tail={text[g].split(' ').length > count} quiet={quiet} />;
}

/** Whole ayat one after another, with their numbers, during a session («آية آية», the random places). */
export function Ayat({ text, from, to, level, session }: { text: readonly string[]; from: number; to: number; level: number; session?: SessionWords }) {
  const size = FLEX_BASE * level;
  return (
    <View style={[s.words, { columnGap: size * NBSP_EM * 1.2, rowGap: size * FLEX_ROW_GAP_EM, justifyContent: 'center', paddingHorizontal: size * 0.4 }]}>
      {Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((g) => [
        ...text[g].split(' ').map((w, i) => hafsWord(`${g}.${i}`, size, w, session, [g, i])),
        session ? (
          <AyahNumber key={g} session={session} g={g} size={size} family={HAFS_FAMILY} color={MARK} room={ROOM_HAFS}>{ar(nOf(g))}</AyahNumber>
        ) : (
          <Word key={g} size={size} family={HAFS_FAMILY} color={MARK} room={ROOM_HAFS}>{ar(nOf(g))}</Word>
        ),
      ])}
    </View>
  );
}

const s = StyleSheet.create({
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  mark: { backgroundColor: '#f1dfae', borderRadius: 6 },
  gap: { borderRadius: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.accentBrass, backgroundColor: C.paper },
  picked: { backgroundColor: '#efc7b8', borderRadius: 6 },
  tap: { minHeight: 40 },
});
