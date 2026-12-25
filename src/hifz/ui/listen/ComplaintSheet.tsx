/** «التطبيق أخطأ»: one complaint about the take just ended, about a word of it or about the whole. Sent only when he presses «أرسل البلاغ». */
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TextInput } from '@/components/ui/TextInput';
import type { ComplaintWhy } from '@/api/tasmeeAi';
import type { Complaint } from '@/tasmee/share';

import { Btn, C, Mut, P, Sheet } from '../kit';
import { quranWord } from './kind';

export type About = { why?: ComplaintWhy; at?: Complaint['at'] };
type Kind = readonly [ComplaintWhy, string, /** What may be written below. */ string];
const LAST: Kind = ['other', 'مشكلة أخرى', 'اكتب ما حدث'];
const MISSED: Kind = ['missed', 'أخطأت ولم ينتبه التطبيق', 'أي كلمة؟ وكيف قرأتها؟ (اختياري)'];
/** About one word. */
const WORD: readonly Kind[] = [
  ['right', 'قرأتها صحيحة', 'توضيح (اختياري)'],
  ['note', 'أخطأت فيها، لكن الملاحظة غير دقيقة', 'كيف قرأتها؟ (اختياري)'],
  MISSED, LAST,
];
/** About the whole take. */
const TAKE: readonly Kind[] = [
  ['stop', 'أوقفني وقراءتي صحيحة', 'عند أي كلمة؟ (اختياري)'],
  MISSED,
  ['note', 'ملاحظة التشكيل أو المد غير صحيحة', 'أي كلمة؟ (اختياري)'],
  ['slow', 'تأخر ظهور الكلمات', 'توضيح (اختياري)'],
  ['deaf', 'لم يسمعني أو لم يتابع قراءتي', 'أين كنت تقرأ؟ وهل حولك صوت؟ (اختياري)'],
  ['early', 'أظهر كلمات لم أقرأها بعد', 'أي كلمة؟ (اختياري)'],
  ['voice', 'صوت التطبيق فتح عليّ خطأً أو في غير وقته', 'متى حدث؟ (اختياري)'],
  ['crash', 'علّق التطبيق أو أُغلق', 'ماذا كنت تفعل؟ (اختياري)'],
  LAST,
];
export const COMPLAINT_NOTE = 'يُرسل ما سمعه التطبيق في هذا التسميع مكتوبًا وقياساته، ومواضع التوقف، ونوع جوالك وإصدار التطبيق. لا يُرسل صوتك ولا اسمك.';

export function ComplaintSheet({ about: now, onClose, onSend }: { about: About | null; onClose: () => void; onSend: (c: Complaint) => void }) {
  // While it slides away it still shows what it was about.
  const kept = useRef(now);
  if (now) kept.current = now;
  const about = kept.current;
  const [why, setWhy] = useState<ComplaintWhy | null>(null);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!now) return;
    setWhy(now.why ?? null);
    setText('');
  }, [now]);
  const L = about?.at ? WORD : TAKE;
  return (
    <Sheet open={!!now} onClose={onClose} title="أخبرنا بخطأ التطبيق" foot={(
      <>
        <Btn icon="send" t="أرسل البلاغ" off={!why || (why === 'other' && !text.trim())} onPress={() => about && why && onSend({ why, at: about.at, text })} />
        <Mut size={12} align="center">{COMPLAINT_NOTE}</Mut>
      </>
    )}>
      {about?.at ? <View style={s.word}><Text allowFontScaling={false} style={quranWord(26)}>{about.at.word}</Text></View> : null}
      <P>ماذا حدث؟</P>
      <View accessibilityRole="radiogroup" style={{ gap: 7 }}>
        {L.map(([k, t]) => (
          <Pressable key={k} onPress={() => setWhy(k)} accessibilityRole="radio" accessibilityLabel={t} accessibilityState={{ checked: why === k }} style={[s.opt, why === k && s.on]}>
            <View style={[s.radio, why === k && { borderColor: C.primaryTeal }]}>{why === k ? <View style={s.dot} /> : null}</View>
            <View style={{ flex: 1 }}><P weight={why === k ? 'semibold' : 'medium'}>{t}</P></View>
          </Pressable>
        ))}
      </View>
      <TextInput value={text} onChangeText={setText} maxLength={300} multiline accessibilityLabel="توضيح" placeholder={L.find(([k]) => k === why)?.[2] ?? 'توضيح (اختياري)'} placeholderTextColor={C.textGhost} style={s.input} />
    </Sheet>
  );
}
const s = StyleSheet.create({
  word: { alignSelf: 'center', borderRadius: 14, paddingHorizontal: 16, backgroundColor: C.surfaceInset },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 48, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: C.borderSand2, backgroundColor: C.field },
  on: { borderColor: C.primaryTeal, backgroundColor: C.picked },
  radio: { width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: C.accentBrassMuted, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.primaryTeal },
  input: { minHeight: 74, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 14, backgroundColor: C.field, padding: 11, textAlignVertical: 'top' },
});
