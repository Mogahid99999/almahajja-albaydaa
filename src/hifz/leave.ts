/** Signing out with something of the memorization still only on this phone (TRD 6.3). */
import { Alert } from 'react-native';

import { nChanges } from './model/words';
import { lastCall } from './sync';

/** True: go on and sign out. Nothing is lost either way: the file stays on the phone for the next sign-in. */
export async function mayLeaveHifz(): Promise<boolean> {
  const n = await lastCall().catch(() => 0);
  if (!n) return true;
  return new Promise((answer) =>
    Alert.alert(
      'لم يُحفظ بعضُ حفظك في حسابك بعد',
      `${nChanges(n)} في سجل حفظك لم يصل إلى الخادم. إن خرجت الآن بقي على هذا الهاتف، ويُرسل حين تدخل حسابك منه.`,
      [
        { text: 'انتظر', style: 'cancel', onPress: () => answer(false) },
        { text: 'اخرج', onPress: () => answer(true) },
      ],
      { cancelable: true, onDismiss: () => answer(false) },
    ),
  );
}
