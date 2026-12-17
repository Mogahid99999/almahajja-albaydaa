/** Around every screen of the module: the student's file is open, the text is read, and the last message is shown. */
import { Redirect, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { openHifz, useHifz } from '../store';
import { useHifzOpen } from '../useHifzOpen';
import { useWarmText } from './ayah';
import { leave } from './go';
import { Btn, C, Head, P, Page } from './kit';
import { isFocus } from './focus';
import { Toast } from './Toast';

export default function Shell() {
  const enabled = useHifzFlagsStore((s) => s.enabled);
  const ready = useHifzOpen();
  const status = useHifz((s) => s.status);
  const path = usePathname();
  useWarmText();
  useEffect(() => () => void useHifz.setState({ toast: null }), []);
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
    </View>
  );
}
