import React from 'react';
import { Pressable } from 'react-native';

import { Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';

export function Btn({ t, onPress, disabled, on, main, bad }: { t: string; onPress: () => void; disabled?: boolean; on?: boolean; main?: boolean; bad?: boolean }) {
  const full = on || main;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={t} accessibilityState={{ disabled: !!disabled, selected: on }}
      style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.pill, backgroundColor: bad ? colors.stateDanger : full ? colors.primaryTeal : colors.surfaceInset, opacity: disabled ? 0.45 : 1 }}>
      <Txt size={12.5} weight="medium" color={full || bad ? colors.onTealPrimary : colors.textSlate}>{t}</Txt>
    </Pressable>
  );
}
