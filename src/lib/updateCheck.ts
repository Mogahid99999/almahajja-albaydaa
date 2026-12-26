/**
 * «فحص التحديثات» (owner, 2026-12-18): a button the student presses to ask, right
 * now, whether there is anything newer.
 *
 * 1. A new store version (Play / App Store, same check as the automatic
 *    prompt) → the student is told and sent to the store page.
 * 2. Otherwise a ready over-the-air update for this version (our own update
 *    server) → downloaded and applied with a restart.
 * 3. Otherwise «أنت على أحدث إصدار».
 */
import * as Updates from 'expo-updates';

import { restartLosesEngine } from '@/tasmee/held';

import { checkStoreUpdate, type StoreUpdate } from './storeUpdate';

export type UpdateCheck =
  | { kind: 'store'; update: StoreUpdate }
  | { kind: 'ota' }
  /** Down, and it starts when the app is opened anew. */
  | { kind: 'next' }
  | { kind: 'none' }
  | { kind: 'error' };

export async function checkForUpdates(): Promise<UpdateCheck> {
  let failed = false;
  try {
    const store = await checkStoreUpdate();
    if (store.available) return { kind: 'store', update: store };
  } catch {
    failed = true;
  }
  try {
    if (Updates.isEnabled) {
      const ota = await Updates.checkForUpdateAsync();
      if (ota.isAvailable) return { kind: 'ota' };
    }
  } catch {
    failed = true;
  }
  return failed ? { kind: 'error' } : { kind: 'none' };
}

/** Download the over-the-air update and restart into it. 'next': it is down, and only the next opening may start it. */
export async function applyOtaUpdate(): Promise<boolean | 'next'> {
  try {
    const r = await Updates.fetchUpdateAsync();
    if (!r.isNew) return false;
    if (restartLosesEngine()) return 'next';
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
}
