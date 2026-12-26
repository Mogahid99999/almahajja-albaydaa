/** Above the page in the review: which note one is at, and the way to the next, on whatever page it is. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { kindTitle, type Item } from '@/tasmee/results';

import { ar } from '../../model/words';
import { C, Ic } from '../kit';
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
      <Pressable onPress={onWhy} accessibilityRole="button" accessibilityLabel={`${kindTitle(i.kind)}، ${i.word}، ${i.reason}`} accessibilityHint="لماذا؟" style={({ pressed }) => [s.mid, pressed && { opacity: 0.7 }]}>
        <View style={s.line}>
          <Txt size={12.5} weight="semibold" color={inkOf(i.kind)} numberOfLines={1} style={{ flexShrink: 1 }}>{kindTitle(i.kind)}</Txt>
          <Txt size={12.5} color={C.textMuted} accessibilityLiveRegion="polite">{`الملاحظة ${ar(at + 1)} من ${ar(L.length)}`}</Txt>
        </View>
        <View style={s.line}>
          <View style={[s.word, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} numberOfLines={1} style={[quranWord(19), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
          <Txt size={13.5} numberOfLines={1} style={{ flex: 1, textAlign: 'left' }}>{i.reason}</Txt>
          <Ic name="info" size={17} color={C.textMuted} />
        </View>
      </Pressable>
      {arrow(at + 1, 'chevron-left', 'الملاحظة التالية')}
    </View>
  );
}

const s = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.field, borderWidth: 1.5, borderRadius: 16, marginHorizontal: 10, marginBottom: 6, paddingVertical: 5 },
  arrow: { width: 42, height: 46, alignItems: 'center', justifyContent: 'center' },
  mid: { flex: 1, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  word: { borderRadius: 10, paddingHorizontal: 2, maxWidth: '55%' },
});
