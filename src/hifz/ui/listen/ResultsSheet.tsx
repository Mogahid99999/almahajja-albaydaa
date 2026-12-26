/** After «انتهيت»: what the take showed, in the student's words. The student decides what it means. */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { AI_NOTE, COVERAGE_NOTE, RIWAYA } from '@/tasmee/explain';
import { byAyah, CLEAN, type Item, type Summary } from '@/tasmee/results';

import { cnt } from '../../model/words';
import { Btn, C, Ic, Link, Mut, P, Sheet, Two } from '../kit';
import { inkOf, quranWord, softOf } from './kind';

export function ResultsSheet({ open, s, onClose, onRedo, onReview, onDone, onItem, disputed = 0, onComplain }: {
  open: boolean;
  s: Summary | null;
  onClose: () => void;
  onRedo?: () => void;
  /** To the pages, with the notes on them. */
  onReview?: () => void;
  onDone?: () => void;
  onItem?: (i: Item) => void;
  /** Words he said he had read right at a stop. */
  disputed?: number;
  /** A complaint about the take; absent where none can be sent. */
  onComplain?: () => void;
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
      <Mut size={12} align="center">{`${RIWAYA}. ${AI_NOTE}`}</Mut>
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
          {byAyah(g.items).map((y) => (
            <View key={y.g} style={st.ayah}>
              <Mut size={12.5}>{y.place}</Mut>
              {y.items.map((i) => {
                const many = i.ks.length > 1;
                return (
                  <Pressable key={i.k} onPress={onItem ? () => onItem(i) : undefined} disabled={!onItem} accessibilityRole={onItem ? 'button' : undefined}
                    accessibilityLabel={`${i.word}، ${i.reason}، ${i.place}`} style={({ pressed }) => [many ? st.run : st.item, pressed && { opacity: 0.75 }]}>
                    <View style={[st.word, many ? st.wide : st.one, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} numberOfLines={1} style={[quranWord(many ? 21 : 23), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
                    <Txt size={14.5} style={{ lineHeight: 23, flexShrink: 1 }}>{i.reason}</Txt>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ))}
      {disputed ? <Mut>{disputed === 1 ? 'كلمة قلت إنك قرأتها صحيحة، فلم تُحسب عليك.' : `${cnt(disputed, '', 'كلمتان', 'كلمات', 'كلمة')} قلت إنك قرأتها صحيحة، فلم تُحسب عليك.`}</Mut> : null}
      {s.clean ? null : <Mut size={12.5}>{COVERAGE_NOTE}</Mut>}
      {onComplain ? <Link t="أخطأ التطبيق؟ أخبرنا" onPress={onComplain} /> : null}
    </Sheet>
  );
}

const st = StyleSheet.create({
  clean: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: C.okBg, borderRadius: 14, padding: 12 },
  sw: { width: 12, height: 12, borderRadius: 4 },
  ayah: { gap: 6, backgroundColor: C.field, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 14, padding: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  /** Several words: they take the row, and what happened is said under them. */
  run: { gap: 3 },
  word: { borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  one: { minWidth: 86, maxWidth: 150 },
  wide: { alignSelf: 'stretch' },
});
