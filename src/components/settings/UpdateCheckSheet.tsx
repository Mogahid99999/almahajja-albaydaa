/**
 * «فحص التحديثات» — opened from the profile. Checks the moment it opens, then:
 * a new store version → «تحديث من المتجر» (opens Play / App Store for this
 * phone); a ready over-the-air update → «تحديث الآن» (downloads, restarts);
 * nothing → «أنت على أحدث إصدار».
 */
import Feather from '@expo/vector-icons/Feather';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { SheetModal } from '@/components/ui/SheetModal';
import { Txt } from '@/components/ui/Txt';
import { colors, radius } from '@/constants/theme';
import { installedVersion, openStoreListing } from '@/lib/storeUpdate';
import { applyOtaUpdate, checkForUpdates, type UpdateCheck } from '@/lib/updateCheck';

const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play';

export function UpdateCheckSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [state, setState] = useState<UpdateCheck | 'checking' | 'applying'>('checking');

  async function run() {
    setState('checking');
    setState(await checkForUpdates());
  }

  useEffect(() => {
    if (visible) void run();
  }, [visible]);

  async function onUpdate() {
    if (state === 'checking' || state === 'applying') return;
    if (state.kind === 'store') {
      onClose();
      void openStoreListing(state.update);
    } else if (state.kind === 'ota') {
      setState('applying');
      const ok = await applyOtaUpdate();
      if (ok !== true) setState({ kind: ok ? 'next' : 'error' });
    }
  }

  let icon: keyof typeof Feather.glyphMap = 'refresh-cw';
  let title = 'جارٍ البحث عن تحديث…';
  let note = '';
  let action: string | null = null;
  if (state === 'applying') {
    title = 'جارٍ تنزيل التحديث…';
    note = 'سيُعاد فتح التطبيق تلقائيًا بعد قليل.';
  } else if (state !== 'checking') {
    if (state.kind === 'next') {
      icon = 'check-circle';
      title = 'نزل التحديث';
      note = 'أغلق التطبيق تمامًا ثم افتحه ليعمل.';
    } else if (state.kind === 'store') {
      icon = 'download';
      title = 'يتوفر إصدار جديد';
      note = `حدّث التطبيق من ${STORE_NAME} لتحصل على أحدث التحسينات والإصلاحات.`;
      action = 'تحديث من المتجر';
    } else if (state.kind === 'ota') {
      icon = 'download';
      title = 'يتوفر تحديث جديد';
      note = 'تحديث سريع يُنزَّل الآن ويُعاد فتح التطبيق بعده.';
      action = 'تحديث الآن';
    } else if (state.kind === 'none') {
      icon = 'check';
      title = 'أنت على أحدث إصدار';
      note = `الإصدار ${installedVersion}`;
    } else {
      icon = 'wifi-off';
      title = 'تعذّر الفحص';
      note = 'تحقّق من اتصالك بالإنترنت ثم حاول مرة أخرى.';
    }
  }
  const busy = state === 'checking' || state === 'applying';
  const failed = !busy && state.kind === 'error';

  return (
    <SheetModal visible={visible} onClose={busy && state === 'applying' ? () => {} : onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Pressable onPress={() => {}} style={styles.sheet}>
          <View style={styles.grip} />
          <View style={styles.icon}>
            {busy ? (
              <ActivityIndicator color={colors.primaryTeal} />
            ) : (
              <Feather name={icon} size={22} color={colors.primaryTeal} />
            )}
          </View>
          <Txt weight="semibold" size={16} color={colors.textInk} align="center">
            {title}
          </Txt>
          {note ? (
            <Txt size={13} color={colors.textMuted} align="center" style={{ lineHeight: 21 }}>
              {note}
            </Txt>
          ) : null}

          {action ? (
            <Pressable
              onPress={() => void onUpdate()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.main, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Txt weight="semibold" size={14.5} color={colors.onTealPrimary}>
                {action}
              </Txt>
            </Pressable>
          ) : null}
          {failed ? (
            <Pressable
              onPress={() => void run()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.main, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Txt weight="semibold" size={14.5} color={colors.onTealPrimary}>
                إعادة الفحص
              </Txt>
            </Pressable>
          ) : null}

          {state !== 'applying' ? (
            <Pressable onPress={onClose} accessibilityRole="button" style={{ alignItems: 'center', paddingVertical: 6 }}>
              <Txt size={13} weight="medium" color={colors.textMuted}>
                {action ? 'لاحقًا' : 'إغلاق'}
              </Txt>
            </Pressable>
          ) : null}
        </Pressable>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.bgSandRaised,
    borderTopLeftRadius: radius.artwork,
    borderTopRightRadius: radius.artwork,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 34,
    gap: 12,
    alignItems: 'stretch',
  } as ViewStyle,
  grip: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderSand2 } as ViewStyle,
  icon: {
    alignSelf: 'center',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(31,74,66,0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  main: {
    marginTop: 4,
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: radius.input,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryTeal,
  } as ViewStyle,
});
