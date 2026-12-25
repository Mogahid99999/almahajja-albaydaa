/**
 * Whether the hifz session may listen (smart تسميع): the dashboard has it on for this student
 * and has not withdrawn it from this phone (src/tasmee/remote.ts), and this binary carries the
 * engine (Android and iPhone; never the web). Otherwise the session is as before.
 */
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { watchCrashes } from '@/tasmee/crash';
import { phoneMay, refreshRemote, thisPhone, useRemote } from '@/tasmee/remote';
import { flushShare } from '@/tasmee/share';
import { flushTasmeeUsage } from '@/tasmee/usage';

import { quranLabTasmee } from '../../modules/quranlab-tasmee';

const look = () => {
  void refreshRemote();
  void flushTasmeeUsage();
  void flushShare();
};
export function useTasmeeAi(): { available: boolean } {
  const here = Platform.OS !== 'web' && !!quranLabTasmee?.isSupported();
  const r = useRemote((s) => s.now);
  useEffect(() => {
    if (!here) return;
    watchCrashes();
    look();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => sub.remove();
  }, [here]);
  return { available: here && r.on && phoneMay(r, thisPhone()) };
}
