/** What was just done, with the way back from it. It never covers what is under it from touches. */
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_NAV_CLEARANCE } from '@/components/navigation/BottomNavBar';
import { useMiniPlayerPad } from '@/hooks/useMiniPlayerPad';

import { hush, useHifz } from '../store';
import { C, Fit, Tag } from './kit';

/** `top`: on screens with their own buttons at the foot. */
export function Toast({ top }: { top: boolean }) {
  const t = useHifz((s) => s.toast);
  const insets = useSafeAreaInsets();
  const mini = useMiniPlayerPad();
  useEffect(() => {
    if (!t) return;
    const x = setTimeout(hush, t.action ? 8000 : 3500);
    return () => clearTimeout(x);
  }, [t]);
  if (!t) return null;
  return (
    <View pointerEvents="box-none" style={[s.at, top ? { top: insets.top + 60 } : { bottom: insets.bottom + BOTTOM_NAV_CLEARANCE + mini + 8 }]}>
      <View style={s.box} pointerEvents="box-none" accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Fit size={14} color={C.onTealPrimary} style={{ lineHeight: 23 }}>{t.text}</Fit>
        {t.action ? (
          <Pressable onPress={() => { hush(); t.action?.(); }} accessibilityRole="button" accessibilityLabel={t.label} style={s.undo}>
            <Tag t={t.label ?? ''} color="#ecd29c" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
const s = StyleSheet.create({
  at: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, backgroundColor: C.primaryTealDeep, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 16, elevation: 8 },
  undo: { minHeight: 40, justifyContent: 'center', marginEnd: -8 },
});
