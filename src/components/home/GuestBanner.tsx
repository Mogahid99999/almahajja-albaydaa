import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { colors, radius } from '@/constants/theme';
import { useCurrentUser } from '@/hooks/useAuth';
import { useSettingsStore } from '@/stores/settingsStore';
import { Txt } from '@/components/ui/Txt';

/**
 * Home card for a guest: says plainly that he is browsing as a guest, what an account adds, and
 * offers both ways in — a new account, or the one he already has. Calm and non-gamified: no
 * pressure, no counts. The × hides it for good (persisted); «دخول» stays in the header.
 */
export function GuestBanner() {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const isGuest = user?.isGuest ?? true;
  const dismissed = useSettingsStore((s) => s.guestBannerDismissed);
  const setDismissed = useSettingsStore((s) => s.setGuestBannerDismissed);

  if (!isGuest || dismissed) return null;

  return (
    <View
      style={{
        marginBottom: 16,
        padding: 14,
        borderRadius: radius.card,
        backgroundColor: 'rgba(31,74,66,0.06)',
        borderWidth: 1,
        borderColor: 'rgba(31,74,66,0.12)',
        gap: 12,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primaryTeal, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="user" size={17} color={colors.onTealPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt size={14.5} weight="semibold" color={colors.primaryTeal}>
            تتصفّح الآن كضيف
          </Txt>
          <Txt size={12.5} color={colors.textMuted} style={{ marginTop: 3, lineHeight: 20 }}>
            الدروس كلها متاحة لك. وبحساب مجاني يُحفظ تقدّمك وتتابعه من أي جهاز.
          </Txt>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إخفاء"
          hitSlop={10}
          onPress={() => setDismissed(true)}
          style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.6 : 1 })}
        >
          <Feather name="x" size={17} color={colors.textGhost} />
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(auth)/register')}
          style={({ pressed }) => ({ flex: 1, height: 42, borderRadius: radius.input, backgroundColor: colors.primaryTeal, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}
        >
          <Txt size={13.5} weight="semibold" color={colors.onTealPrimary}>
            إنشاء حساب
          </Txt>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/sign-in')}
          style={({ pressed }) => ({ flex: 1, height: 42, borderRadius: radius.input, borderWidth: 1, borderColor: colors.primaryTeal, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
        >
          <Txt size={13.5} weight="semibold" color={colors.primaryTeal}>
            لديّ حساب
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}
