import { Redirect } from 'expo-router';

import { HifzLab } from '@/hifz/lab';

/** Phase 0 experiments of the memorization module: internal builds only. */
export default function HifzLabScreen() {
  return process.env.EXPO_PUBLIC_HIFZ_LAB === '1' ? <HifzLab /> : <Redirect href="/" />;
}
