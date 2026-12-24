/** After «انتهيت»: what the take showed, in the student's words. The student decides what it means. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { AI_NOTE, COVERAGE_NOTE } from '@/tasmee/explain';
import { CLEAN, type Item, type Summary } from '@/tasmee/results';

import { Btn, C, Ic, Mut, P, Sheet, Two } from '../kit';
import { inkOf, quranWord, softOf } from './kind';

export function ResultsSheet({ open, s, onClose, onRedo, onReview, onDone, onItem }: {
  open: boolean;
  s: Summary | null;
  onClose: () => void;
  onRedo?: () => void;
  /** To the pages, with the notes on them. */
  onReview?: () => void;
  onDone?: () => void;
  onItem?: (i: Item) => void;
}) {
  if (!s) return null;
  const foot = (
    <>
      {onRedo || onReview || onDone ? (
        <Two>
          {onRedo ? <Btn soft icon="rotate-ccw" t="أعد التسميع" onPress={onRedo} /> : null}
          {s.clean || !onReview ? (onDone ? <Btn t="تم" onPress={onDone} /> : null) : <Btn icon="book-open" t="راجعها في الصفحات" onPress={onReview} />}
        </Two>
      ) : null}
      <Mut size={12} align="center">{AI_NOTE}</Mut>
    </>
  );
  return (
    <Sheet open={open} onClose={onClose} title={s.title} foot={foot}>
      <P>{s.lead}</P>
      {s.clean ? (
        <View style={st.clean}><Ic name="check-circle" size={22} color={C.okInk} /><Txt size={15} weight="semibold" color={C.okInk} style={{ flex: 1 }}>{CLEAN}</Txt></View>
      ) : null}
      {s.groups.map((g) => (
        <View key={g.kind} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <View style={[st.sw, { backgroundColor: inkOf(g.kind) }]} />
            <Txt size={15} weight="semibold" accessibilityRole="header">{g.title}</Txt>
          </View>
          {g.items.map((i) => (
            <Pressable key={`${i.kind}.${i.k}`} onPress={onItem ? () => onItem(i) : undefined} disabled={!onItem} accessibilityRole={onItem ? 'button' : undefined}
              accessibilityLabel={`${i.word}، ${i.reason}، ${i.place}`} style={({ pressed }) => [st.item, pressed && { opacity: 0.75 }]}>
              <View style={[st.word, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} numberOfLines={1} style={[quranWord(23), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
              <View style={{ flex: 1, gap: 1 }}>
                <Txt size={14.5} style={{ lineHeight: 23 }}>{i.reason}</Txt>
                <Mut size={12.5}>{i.place}</Mut>
              </View>
            </Pressable>
          ))}
        </View>
      ))}
      {s.clean ? null : <Mut size={12.5}>{COVERAGE_NOTE}</Mut>}
    </Sheet>
  );
}

const st = StyleSheet.create({
  clean: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: C.okBg, borderRadius: 14, padding: 12 },
  sw: { width: 12, height: 12, borderRadius: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.field, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 14, padding: 8 },
  word: { minWidth: 86, maxWidth: 140, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
