/**
 * «ساعدنا في تحسين التسميع الذكي»: asked once, when the smart تسميع is first opened. «أشارك» is
 * the main button and «لا أشارك» an underlined line below it (the owner's choice); nothing is chosen beforehand, and the feature is the
 * same whatever he answers. The dashboard may withdraw the sheet or change its title and
 * words; what is sent and what is not is said here, by the app itself, because it is what the app does.
 */
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useRemote } from '@/tasmee/remote';

import { Btn, C, Ic, Mut, P, Sheet, type Icon } from '../kit';
import { SHARE } from './texts';

export function ShareSheet({ open, onAnswer, onClose }: { open: boolean; onAnswer: (yes: boolean) => void; onClose: () => void }) {
  const texts = useRemote((s) => s.now.texts);
  return (
    <Sheet open={open} onClose={onClose} title={texts.title ?? SHARE.title} foot={(
      <>
        <Btn big t="أشارك" onPress={() => onAnswer(true)} style={{ alignSelf: 'stretch' }} />
        <Pressable onPress={() => onAnswer(false)} accessibilityRole="button" accessibilityLabel="لا أشارك" style={({ pressed }) => [s.no, pressed && { opacity: 0.6 }]}>
          <Txt size={14.5} weight="medium" color={C.textSlate} style={{ textDecorationLine: 'underline', lineHeight: 24 }}>لا أشارك</Txt>
        </Pressable>
        <Mut size={12} align="center">{SHARE.foot}</Mut>
      </>
    )}>
      <P>{texts.body ?? SHARE.body}</P>
      <Fact icon="file-text" t="يُرسل" d={SHARE.sent} ink={C.primaryTeal} />
      <Fact icon="mic-off" t="لا يُرسل" d={SHARE.not} ink={C.bad} />
      <P>{texts.thanks ?? SHARE.thanks}</P>
    </Sheet>
  );
}
const Fact = ({ icon, t, d, ink }: { icon: Icon; t: string; d: string; ink: string }) => (
  <View style={s.fact} accessible accessibilityLabel={`${t}: ${d}`}>
    <Ic name={icon} size={19} color={ink} />
    <View style={{ flex: 1 }}>
      <Txt size={14.5} weight="semibold" color={ink} style={{ lineHeight: 23 }}>{t}</Txt>
      <P>{d}</P>
    </View>
  </View>
);
const s = StyleSheet.create({
  no: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 20 },
  fact: { flexDirection: 'row', gap: 11, backgroundColor: C.field, borderWidth: 1, borderColor: C.borderSand2, borderRadius: 14, padding: 12 },
});
