import Feather from '@expo/vector-icons/Feather';
import { Link, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { TextInput } from '@/components/ui/TextInput';

import { AuthTabs, GuestSkip } from '@/components/auth/AuthTabs';
import { SupportContactLink } from '@/components/SupportContactLink';
import { CountryCodeButton } from '@/components/ui/PhoneInput';
import { DEFAULT_COUNTRY_CODE } from '@/constants/countries';
import { Card, ConcentricMotif, Logo, Screen, Txt } from '@/components/ui';
import { colors, fonts, radius, shadows } from '@/constants/theme';
import { useSignIn } from '@/hooks/useAuth';
import { arabicAuthError } from '@/lib/authErrors';

export default function SignInScreen() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  // A number typed without its calling code needs the country to be found.
  const needsCountry = /^[0-9٠-٩][0-9٠-٩ -]*$/.test(identifier.trim());
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const signIn = useSignIn();

  // Android system back mirrors «المتابعة كضيف» below: pop back to wherever
  // the student came from when there is history, otherwise (this screen was
  // reached via `replace` — e.g. right after signing out — so a plain back
  // would close the app) land on Home as a guest. Focus-scoped so a pushed
  // /register or /reset-password on top keeps its own default back behavior.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (router.canGoBack()) return false;
        router.replace('/');
        return true;
      });
      return () => sub.remove();
    }, [router]),
  );

  // Guest-first removed AuthGate's "bounce out of (auth)" for signed-in users (so
  // guests can stay here to register), so a returning sign-in must navigate itself.
  // Land on Home; AuthGate then redirects to /admin if the account is an admin.
  const onSubmit = () =>
    signIn.mutate({ identifier, password, countryCode }, { onSuccess: () => router.replace('/') });

  return (
    // Scroll + keyboard-avoid (same fix as register): the old scroll={false} +
    // centered layout cut off the bottom links on a 720×1280 screen, and the
    // keyboard buried the password field + «دخول» with no scroll escape.
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
    <Screen scroll contentStyle={{ flexGrow: 1 }} bottomPad={40} keyboardShouldPersistTaps="handled">
      {/* Brand — marginTop (not container paddingTop, which would displace the
          status-bar scrim) gives the logo breathing room from the top edge. */}
      <GuestSkip />
      <View style={{ alignItems: 'center', marginTop: 10, marginBottom: 24 }}>
        <Logo size={64} />
        <Txt weight="display" size={26} color={colors.primaryTeal} style={{ marginTop: 12 }}>
          المَحجّة البَيْضَاء
        </Txt>
        <Txt size={12} color={colors.textGhost} style={{ marginTop: 4 }}>
          مجالس الدروس الشرعية
        </Txt>
      </View>

      <Card style={{ padding: 20, overflow: 'hidden' }}>
        <ConcentricMotif size={180} color="rgba(31,74,66,0.05)" style={{ top: -40 }} />
        <AuthTabs now="sign-in" />

        <Field label="البريد الإلكتروني أو رقم الهاتف">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {needsCountry ? (
              <CountryCodeButton countryCode={countryCode} onChange={setCountryCode} height={50} />
            ) : null}
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              placeholder="example@gmail.com أو 09xxxxxxxx"
              placeholderTextColor={colors.textGhost}
              autoCapitalize="none"
              keyboardType="default"
              style={[inputStyle, { flex: 1 }]}
            />
          </View>
        </Field>

        <Field label="كلمة المرور">
          <View style={pwWrapStyle}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.textGhost}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              style={pwInputStyle}
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              hitSlop={8}
              style={{ paddingHorizontal: 12, height: '100%', justifyContent: 'center' }}
              accessibilityLabel={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            >
              <Feather name={showPassword ? 'eye-off' : 'eye'} size={18} color={colors.textFaint} />
            </Pressable>
          </View>
        </Field>

        <Link href="/reset-password" asChild>
          <Pressable hitSlop={8} style={{ alignSelf: 'flex-end', marginTop: -4, marginBottom: 16 }}>
            <Txt size={13.5} weight="medium" color={colors.accentBrassMuted}>
              نسيت كلمة المرور؟
            </Txt>
          </Pressable>
        </Link>

        {signIn.isError ? (
          <Txt size={13} color={colors.stateDanger} style={[arabicTextStyle, { marginBottom: 10, lineHeight: 21 }]}>
            {arabicAuthError(signIn.error)}
          </Txt>
        ) : null}

        <Pressable
          onPress={onSubmit}
          disabled={signIn.isPending}
          style={[
            {
              backgroundColor: colors.primaryTeal,
              borderRadius: radius.input,
              height: 50,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: signIn.isPending ? 0.7 : 1,
            },
            shadows.button,
          ]}
        >
          <Txt weight="semibold" size={16} color={colors.onTealPrimary}>
            {signIn.isPending ? 'جارٍ الدخول…' : 'دخول'}
          </Txt>
        </Pressable>
      </Card>

      {/* Support contact — only when an admin has set the link (empty = hidden) */}
      <SupportContactLink style={{ marginTop: 22 }} />
    </Screen>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Txt size={13} weight="semibold" color={colors.textSlate} style={[arabicTextStyle, { marginBottom: 7 }]}>
        {label}
      </Txt>
      {children}
    </View>
  );
}

// Confirmed on-device (see the same fix in components/ui/Txt.tsx):  this
// app's forced-RTL setup renders `textAlign: 'right'` flush LEFT and 'left'
// flush RIGHT for any box wider than its content, unconditionally.
const visualRightTextAlign = 'left';
const visualLeftTextAlign = 'right';

const arabicTextStyle = {
  textAlign: visualRightTextAlign as 'left' | 'right',
  writingDirection: 'rtl' as const,
};

const inputStyle = {
  height: 50,
  borderWidth: 1,
  borderColor: colors.borderSand2,
  borderRadius: radius.input,
  backgroundColor: colors.surfaceWhite,
  paddingHorizontal: 14,
  textAlign: visualLeftTextAlign as 'left' | 'right',
  writingDirection: 'ltr' as const,
  fontFamily: fonts.body,
  fontSize: 15,
  color: colors.textInk,
};

// Password field: same box as inputStyle, but a row so the show/hide eye sits
// inside it (on the left in RTL).
const pwWrapStyle = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  height: 50,
  borderWidth: 1,
  borderColor: colors.borderSand2,
  borderRadius: radius.input,
  backgroundColor: colors.surfaceWhite,
};

const pwInputStyle = {
  flex: 1,
  height: '100%' as const,
  paddingHorizontal: 14,
  textAlign: visualLeftTextAlign as 'left' | 'right',
  writingDirection: 'ltr' as const,
  fontFamily: fonts.body,
  fontSize: 15,
  color: colors.textInk,
};
