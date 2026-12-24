/**
 * Whether the hifz session may listen (smart تسميع): the remote switch is not off, the phone
 * is an Android one, and this binary carries the engine. Otherwise the session is as before.
 *
 * Read from the query cache itself (it is kept between openings, so the last answer holds
 * offline), not through a query observer: the session screens are also drawn where there is
 * no query provider around them.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { getTasmeeAiEnabled } from '@/api/appContent';
import { queryKeys } from '@/constants/queryKeys';
import { queryClient } from '@/lib/queryClient';

import { quranLabTasmee } from '../../modules/quranlab-tasmee';

const subscribe = (notify: () => void) => queryClient.getQueryCache().subscribe(notify);
const read = () => queryClient.getQueryData<boolean>(queryKeys.tasmeeAi);

export function useTasmeeAi(): { available: boolean } {
  const here = Platform.OS === 'android' && !!quranLabTasmee?.isSupported();
  const flag = useSyncExternalStore(subscribe, read, read);
  useEffect(() => {
    if (here) void queryClient.fetchQuery({ queryKey: queryKeys.tasmeeAi, queryFn: getTasmeeAiEnabled, staleTime: 3_600_000 }).catch(() => {});
  }, [here]);
  return { available: here && flag !== false };
}
