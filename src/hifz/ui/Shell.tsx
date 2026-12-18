/** Around every screen of the module: the student's file is open, the text is read, and the last message is shown. */
import { markQuran, QU } from '@/quran/usage';
import { Redirect, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { openHifz, say, useHifz } from '../store';
import { answerOffer, useHifzSync } from '../sync';
import { useHifzOpen } from '../useHifzOpen';
import { useWarmText } from './ayah';
import { leave } from './go';
import { Btn, C, Head, Mut, P, Page, Sheet } from './kit';
import { isFocus } from './focus';
import { Toast } from './Toast';

/** A guest who worked here, then signed in to an account they already had. */
function GuestWork() {
  const offer = useHifzSync((s) => s.offer);
  const answer = (yes: boolean) => void answerOffer(yes).then(() => yes && say('أُضيف إلى حسابك'), () => say('تعذّرت الإضافة. ما سجّلته باقٍ على الهاتف.'));
  return (
    <Sheet open={!!offer} onClose={() => answer(false)} title="أضف ما سجّلته هنا إلى حسابك؟">
      <P>سجّلت في حفظك على هذا الهاتف قبل أن تدخل حسابك. إن أضفته اجتمع مع ما في الحساب، ولا يُغيَّر شيء أعددته فيه من قبل.</P>
      <Btn big t="أضفه إلى حسابي" onPress={() => answer(true)} />
      <Btn soft t="لا، ليس لي" onPress={() => answer(false)} />
      <Mut align="center">إن تركته بقي على الهاتف، ولا يظهر في حسابك.</Mut>
    </Sheet>
  );
}

export default function Shell() {
  const enabled = useHifzFlagsStore((s) => s.enabled);
  const ready = useHifzOpen();
  const status = useHifz((s) => s.status);
  const path = usePathname();
  useWarmText();
  useEffect(() => () => void useHifz.setState({ toast: null }), []);
  useEffect(() => {
    if (ready) markQuran(QU.OPEN);
  }, [ready]);
  if (!enabled) return <Redirect href="/(student)" />;
  if (!ready)
    return (
      <Page head={<Head title="حفظ القرآن" onBack={leave} />}>
        {status === 'error' ? (
          <><P align="center">تعذّر فتح بيانات حفظك على هذا الهاتف. لم يُحذف منها شيء.</P><Btn t="أعد المحاولة" onPress={() => void openHifz(useHifz.getState().uid ?? '')} /></>
        ) : <ActivityIndicator color={C.primaryTeal} style={{ marginTop: 80 }} />}
      </Page>
    );
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bgSand } }} />
      <Toast top={isFocus(path)} />
      {isFocus(path) ? null : <GuestWork />}
    </View>
  );
}
