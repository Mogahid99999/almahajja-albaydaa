import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { Platform, Pressable, View } from 'react-native';

import { Txt } from '@/components/ui/Txt';
import { colors, radius } from '@/constants/theme';

type Tab = 'sign-in' | 'register';
const TABS: readonly [Tab, string][] = [
  ['sign-in', 'تسجيل الدخول'],
  ['register', 'حساب جديد'],
];

/**
 * The two ways into an account, side by side at the head of the form and of equal weight: the one
 * that is open is filled. Pressing the other puts its screen in this one's place, so «back» never
 * walks through the two of them.
 */
export function AuthTabs({ now }: { now: Tab }) {
  const router = useRouter();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: radius.input + 4, backgroundColor: colors.surfaceInset, marginBottom: 18 }}>
      {TABS.map(([k, t]) => {
        const on = k === now;
        return (
          <Pressable
            key={k}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => (on ? undefined : router.replace(k === 'register' ? '/register' : '/sign-in'))}
            style={({ pressed }) => ({ flex: 1, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.primaryTeal : 'transparent', opacity: pressed && !on ? 0.6 : 1 })}
          >
            <Txt size={14.5} weight="semibold" color={on ? colors.onTealPrimary : colors.textSlate}>
              {t}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Leaving the account screens without an account, where «skip» is looked for: the top corner.
 * A guest session already exists behind these screens (SessionGate), so nothing is signed in or
 * out. Phones only: the web is the staff dashboard, which has no guest.
 */
export function GuestSkip() {
  const router = useRouter();
  if (Platform.OS === 'web') return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 6 }}>
      <Pressable
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="المتابعة كضيف دون تسجيل الدخول"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, height: 40, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: colors.surfaceInset, opacity: pressed ? 0.6 : 1 })}
      >
        <Txt size={13.5} weight="semibold" color={colors.textSlate}>
          المتابعة كضيف
        </Txt>
        <Feather name="chevron-left" size={17} color={colors.textSlate} />
      </Pressable>
    </View>
  );
}
