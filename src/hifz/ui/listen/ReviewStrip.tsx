/** Above the page in the review: which note one is at, and the way to the next, on whatever page it is. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { kindTitle, type Item } from '@/tasmee/results';

import { ar } from '../../model/words';
import { C, Ic, Link } from '../kit';
import { inkOf, quranWord, softOf } from './kind';

export function ReviewStrip({ L, at, onGo, onWhy }: { L: readonly Item[]; at: number; onGo: (i: number) => void; onWhy: () => void }) {
  const i = L[at];
  if (!i) return null;
  const arrow = (to: number, icon: 'chevron-right' | 'chevron-left', t: string) => {
    const off = to < 0 || to >= L.length;
    return (
      <Pressable onPress={() => onGo(to)} disabled={off} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ disabled: off }} hitSlop={6} style={({ pressed }) => [s.arrow, off && { opacity: 0.25 }, pressed && { opacity: 0.6 }]}>
        <Ic name={icon} size={22} />
      </Pressable>
    );
  };
  return (
    <View style={[s.box, { borderColor: inkOf(i.kind) }]}>
      {arrow(at - 1, 'chevron-right', 'الملاحظة السابقة')}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt size={12.5} color={C.textMuted} align="center" accessibilityLiveRegion="polite">{`الملاحظة ${ar(at + 1)} من ${ar(L.length)}`}</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <View style={[s.word, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} numberOfLines={1} style={[quranWord(20), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
          <View style={{ flexShrink: 1, alignItems: 'flex-start' }}>
            <Txt size={13} weight="semibold" color={inkOf(i.kind)} numberOfLines={1}>{kindTitle(i.kind)}</Txt>
            <Link t="لماذا؟" align="right" onPress={onWhy} />
          </View>
        </View>
      </View>
      {arrow(at + 1, 'chevron-left', 'الملاحظة التالية')}
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.field, borderWidth: 1.5, borderRadius: 16, marginHorizontal: 10, marginBottom: 6, paddingVertical: 4 },
  arrow: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  word: { borderRadius: 10, paddingHorizontal: 4, maxWidth: 150 },
});
