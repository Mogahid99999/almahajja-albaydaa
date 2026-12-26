/**
 * Tells the server which version this phone runs, for the account's page in the dashboard: at the
 * first open that runs something new (a store version or one of our updates) or under another account,
 * and not again until that changes.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { sendAppHere, type AppHere } from '@/api/userApps';

import { APP_VERSION } from './version';

const KEY = 'app-here-told';

export function whatRuns(): AppHere | null {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return null;
  const x = Constants.expoConfig;
  const build = Number(Platform.OS === 'android' ? x?.android?.versionCode : x?.ios?.buildNumber);
  const os = parseInt(String(Platform.Version), 10);
  const own = Updates.isEnabled && !Updates.isEmbeddedLaunch && Updates.createdAt ? Updates.createdAt.toISOString() : null;
  return { pf: Platform.OS === 'android' ? 1 : 2, app: APP_VERSION, build: Number.isFinite(build) ? build : null, os: Number.isFinite(os) ? os : null, upd: own };
}

/** Never throws: told at the next open when it could not be now. */
export async function tellAppHere(userId: string | undefined): Promise<void> {
  try {
    const x = whatRuns();
    if (!x || !userId) return;
    const mark = [userId, x.app, x.build, x.os, x.upd].join('|');
    if ((await AsyncStorage.getItem(KEY)) === mark) return;
    await sendAppHere(x);
    await AsyncStorage.setItem(KEY, mark);
  } catch {
    /* next open */
  }
}
