/**
 * Official store rating (owner, 2026-12-18), beside — never instead of — the
 * app's own rating sheet (RatingPromptModal → submit_rating → /admin/ratings).
 *
 * Two independent ways in:
 *  1. The official in-app review window (Google Play In-App Review / App Store
 *     SKStoreReviewController) through expo-store-review. Per both stores'
 *     policies it is NEVER opened from a button and never depends on the
 *     internal stars: it is asked for only at a natural pause (a lecture just
 *     completed, app in front) once the person has really used the app, and at
 *     most once every ASK_GAP_DAYS. The stores keep their own quota on top and
 *     may show nothing — there is no way to know, so nothing waits on it.
 *  2. A button («قيّم التطبيق في المتجر») that opens the store's review page
 *     directly — what both stores advise for a button.
 *
 * The native module only exists from the build that added it: on older builds
 * requireOptionalNativeModule is null and the automatic window simply never
 * runs (the store link still works).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { AppState, Linking, Platform } from 'react-native';

import { getUsageSeconds } from './ratingPrompt';

type StoreReviewNative = {
  isAvailableAsync?: () => Promise<boolean>;
  requestReview?: () => Promise<void>;
};

const native =
  Platform.OS === 'web' ? null : requireOptionalNativeModule<StoreReviewNative>('ExpoStoreReview');

const APP_STORE_ID = '6791291132';
const androidPackage = Constants.expoConfig?.android?.package ?? 'com.riwaqalilm.app';

const FIRST_SEEN_KEY = 'riwaq-store-review-first-seen';
const LAST_ASKED_KEY = 'riwaq-store-review-last-asked';

/** Real use before the first ask: three hours in front, over at least a week. */
export const MIN_USAGE_SECONDS = 3 * 3600;
export const MIN_DAYS_INSTALLED = 7;
/** Never ask again sooner than this (Apple caps at 3 a year; Google has its own quota). */
export const ASK_GAP_DAYS = 120;
const DAY_MS = 86_400_000;

/** Pure: may the official window be asked for now? */
export function mayAskOfficial(s: {
  now: number;
  firstSeen: number;
  lastAsked: number | null;
  usageSeconds: number;
}): boolean {
  if (s.usageSeconds < MIN_USAGE_SECONDS) return false;
  if (s.now - s.firstSeen < MIN_DAYS_INSTALLED * DAY_MS) return false;
  if (s.lastAsked != null && s.now - s.lastAsked < ASK_GAP_DAYS * DAY_MS) return false;
  return true;
}

async function readNumber(key: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const n = raw == null ? NaN : Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Remember the first day this install was used (the week counts from here). */
export async function noteFirstSeen(now = Date.now()): Promise<number> {
  const seen = await readNumber(FIRST_SEEN_KEY);
  if (seen != null) return seen;
  try {
    await AsyncStorage.setItem(FIRST_SEEN_KEY, String(now));
  } catch {
    // Non-fatal.
  }
  return now;
}

let busyElsewhere: () => boolean = () => false;
/** The root layout says when another window is up (live, tour, update, popup, internal rating). */
export function setStoreReviewBlocker(fn: () => boolean) {
  busyElsewhere = fn;
}

let askedThisSession = false;

/**
 * A natural pause happened (a lecture just completed). Asks for the official
 * window if every condition holds; otherwise does nothing. Never throws.
 */
export async function maybeAskOfficialReview(now = Date.now()): Promise<boolean> {
  try {
    if (!native?.requestReview || askedThisSession) return false;
    if (AppState.currentState !== 'active' || busyElsewhere()) return false;
    const firstSeen = await noteFirstSeen(now);
    const ok = mayAskOfficial({
      now,
      firstSeen,
      lastAsked: await readNumber(LAST_ASKED_KEY),
      usageSeconds: await getUsageSeconds(),
    });
    if (!ok) return false;
    if (native.isAvailableAsync && !(await native.isAvailableAsync())) return false;
    askedThisSession = true;
    await AsyncStorage.setItem(LAST_ASKED_KEY, String(now));
    await native.requestReview();
    return true;
  } catch {
    return false;
  }
}

/** The store's own review page — what the «قيّم في المتجر» buttons open. */
export async function openStoreReviewPage(): Promise<void> {
  if (Platform.OS === 'android') {
    await Linking.openURL(`market://details?id=${androidPackage}`).catch(() =>
      Linking.openURL(`https://play.google.com/store/apps/details?id=${androidPackage}`),
    );
    return;
  }
  if (Platform.OS === 'ios') {
    await Linking.openURL(`itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`).catch(() =>
      Linking.openURL(`https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`),
    );
  }
}

/** For tests. */
export function resetStoreReviewSession() {
  askedThisSession = false;
}
