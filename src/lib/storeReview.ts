/**
 * Official store rating (owner, 2026-12-18), beside — never instead of — the
 * app's own rating sheet (RatingPromptModal → submit_rating → /admin/ratings).
 *
 * Two independent ways in:
 *  1. The official in-app review window (Google Play In-App Review / App Store
 *     SKStoreReviewController) through expo-store-review. Per both stores'
 *     policies it is NEVER opened from a button and never depends on the
 *     internal stars: it is asked for only at a natural pause (a lecture
 *     completed, or a live attended and left) once the person has really used
 *     the app, and at most once every ASK_GAP_DAYS. A pause reached with the
 *     screen off waits for the return to the app (owner, 2026-12-26: people
 *     who listen that way were never asked). The stores keep their own quota on
 *     top and may show nothing — there is no way to know, so nothing waits on it.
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

const LAST_ASKED_KEY = 'riwaq-store-review-last-asked';

/** Real use before the first ask: three hours with the app in front. */
export const MIN_USAGE_SECONDS = 3 * 3600;
/** Never ask again sooner than this (Apple caps at 3 a year; Google has its own quota). */
export const ASK_GAP_DAYS = 120;
const DAY_MS = 86_400_000;

/** Pure: may the official window be asked for now? */
export function mayAskOfficial(s: {
  now: number;
  lastAsked: number | null;
  usageSeconds: number;
}): boolean {
  if (s.usageSeconds < MIN_USAGE_SECONDS) return false;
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

let busyElsewhere: () => boolean = () => false;
/** The root layout says when another window is up (live, tour, update, popup, internal rating). */
export function setStoreReviewBlocker(fn: () => boolean) {
  busyElsewhere = fn;
}

/** Let the screen settle first (the player's end, the room closing, the app coming back). */
const SETTLE_MS = 2000;
/** Less than this in a live is a look or a failed join, not a sitting. */
export const MIN_LIVE_MS = 5 * 60_000;

let askedThisSession = false;
/** A natural pause was reached and not answered yet (screen off, or another window was up). */
let pending = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function tryLater() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void askIfPending();
  }, SETTLE_MS);
}

/** A natural pause: ask now if the app is in front, else on the return to it. */
export function noteReviewMoment(): void {
  if (!native?.requestReview || askedThisSession) return;
  pending = true;
  if (AppState.currentState === 'active') tryLater();
}

if (native?.requestReview) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active' && pending) tryLater();
  });
}

let liveSince: number | null = null;
/** Follows the live room: leaving it after a real sitting is a natural pause. */
export function followLiveForReview(live: { inSession: boolean; connected: boolean }, now = Date.now()): void {
  if (live.inSession) {
    if (live.connected) liveSince ??= now;
    return;
  }
  const since = liveSince;
  liveSince = null;
  if (since != null && now - since >= MIN_LIVE_MS) noteReviewMoment();
}

/** Asks for the official window if every condition holds; otherwise does nothing. Never throws. */
async function askIfPending(): Promise<void> {
  try {
    if (!native?.requestReview || !pending || askedThisSession) return;
    // Still pending: the next return to the app tries again.
    if (AppState.currentState !== 'active' || busyElsewhere()) return;
    pending = false;
    const now = Date.now();
    const ok = mayAskOfficial({
      now,
      lastAsked: await readNumber(LAST_ASKED_KEY),
      usageSeconds: await getUsageSeconds(),
    });
    if (!ok) return;
    if (native.isAvailableAsync && !(await native.isAvailableAsync())) return;
    askedThisSession = true;
    await AsyncStorage.setItem(LAST_ASKED_KEY, String(now));
    await native.requestReview();
  } catch {
    // Never in the way of anything else.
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
  pending = false;
  liveSince = null;
  if (timer) clearTimeout(timer);
  timer = null;
}
