/**
 * «فحص التحديثات» at the very bottom of Home: a quiet line with the installed
 * version under it, opening the same sheet as the profile row.
 */
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { UpdateCheckSheet } from '@/components/settings/UpdateCheckSheet';
import { Txt } from '@/components/ui/Txt';
import { colors } from '@/constants/theme';
import { appVersionLabel } from '@/lib/version';

export function HomeUpdateCheck({ style }: { style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[{ alignItems: 'center' }, style]}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`فحص التحديثات، ${appVersionLabel()}`}
        hitSlop={8}
        style={({ pressed }) => [{ alignItems: 'center', paddingVertical: 10, paddingHorizontal: 18, gap: 2 }, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Feather name="refresh-cw" size={14} color={colors.primaryTeal} />
          <Txt weight="semibold" size={14} color={colors.primaryTeal}>فحص التحديثات</Txt>
        </View>
        <Txt size={12} color={colors.textMuted}>{appVersionLabel()}</Txt>
      </Pressable>
      <UpdateCheckSheet visible={open} onClose={() => setOpen(false)} />
    </View>
  );
}
