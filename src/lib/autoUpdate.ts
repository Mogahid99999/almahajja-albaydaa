/**
 * Our over-the-air updates apply themselves (owner, 2026-12-25: «يتم بمجرد فتح التطبيق، بغض النظر عن أي شاشة»).
 *
 * 1. At opening the phone asks the server while the opening screen shows. If there is an update,
 *    the opening screen stays until it is down, and the app starts on it: he is on no screen yet.
 * 2. When that would take too long (a slow connection), he goes in and the update comes behind him.
 *    It then starts on whatever screen he is browsing and brings him back to that screen. Where a
 *    restart would take something from him (a recitation, a test, a live lesson, a form), or while
 *    something plays, it waits until he leaves.
 * 3. Coming back to the app asks again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, Platform } from 'react-native';

import { useListening } from '@/hifz/recite/listen';
import { useDownloadsStore } from '@/stores/downloadsStore';
import { useLiveStore } from '@/stores/liveStore';
import { usePlayerStore } from '@/stores/playerStore';
import { restartLosesEngine } from '@/tasmee/held';

/** Screens only looked at: all they show comes back after a restart. A screen not named here waits. */
const BROWSING = new RegExp(
  '^/(' +
    'journey|journey-map|profile|downloads|notifications|search|recent|featured|schedule|about|activity|badges|benefits|bookmarks|harvest|certificates|sheikh-info|mushaf|' +
    'section/[^/]+|lecture-benefits/[^/]+|series-benefits/[^/]+|certificate/[^/]+|reminder/[^/]+|' +
    'hifz|hifz/(guide|settings|log|exams|exam-log|challenges|mutashabihat|juz/[^/]+)' +
    ')?$',
);
/** May the app restart into the update now, without taking anything from him? */
export const mayRestart = (path: string, busy: boolean): boolean => !busy && BROWSING.test(path);

/** The answer itself is a moment; the opening screen waits for it only this long. */
const ANSWER_MS = 3000;
/** The longest the opening screen stays for a download. */
const OPENING_MS = 12_000;
/** Is the opening screen to stay for the update? `ms`: since the app opened. */
export const holdsOpening = (u: { isChecking: boolean; isDownloading: boolean; isUpdatePending: boolean }, ms: number): boolean =>
  u.isDownloading || u.isUpdatePending ? ms < OPENING_MS : u.isChecking && ms < ANSWER_MS;

const SETTLE_MS = 400;
const ASK_EVERY_MS = 2 * 60_000;
const TRIED_KEY = 'ota-auto-tried';
const BACK_KEY = 'ota-back-to';
const BACK_WITHIN_MS = 60_000;

const busy = () =>
  usePlayerStore.getState().isPlaying ||
  useLiveStore.getState().session !== null ||
  useListening.getState().state === 'on' || useListening.getState().state === 'wait' ||
  Keyboard.isVisible() ||
  Object.values(useDownloadsStore.getState().byLectureId).some((d) => d.status === 'downloading');

const opened = Date.now();
let asked = opened; // the system itself asks at a cold start

/** False when it did not restart. An update that would not start is not tried again and again. */
export async function restart(id: string, backTo?: string): Promise<false> {
  // The next opening takes it.
  if (restartLosesEngine()) return false;
  try {
    if ((await AsyncStorage.getItem(TRIED_KEY)) === id) return false;
    await AsyncStorage.setItem(TRIED_KEY, id);
    if (backTo && backTo !== '/') await AsyncStorage.setItem(BACK_KEY, JSON.stringify({ to: backTo, at: Date.now() }));
    await Updates.reloadAsync();
  } catch {
    /* The next cold start takes it. */
  }
  return false;
}

function usePending() {
  const u = Updates.useUpdates();
  return { u, id: u.isUpdatePending ? u.downloadedUpdate?.updateId ?? String(u.downloadedUpdate?.createdAt ?? 'pending') : null };
}

/**
 * For the opening screen: why it is to stay, if it is: the answer has not come, or the update is on its way. `ready`: the app could go on
 * now; the restart waits for it, so a sign-in on its way is not cut.
 */
function useOpening(ready: boolean): 'asking' | 'updating' | null {
  const { u, id } = usePending();
  const [over, setOver] = useState(!Updates.isEnabled);
  const [, tick] = useState(0);
  const hold = !over && holdsOpening(u, Date.now() - opened);
  useEffect(() => {
    if (!hold) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [hold]);
  // Once he is in, the opening does not come back.
  useEffect(() => {
    if (ready && !hold) setOver(true);
  }, [ready, hold]);
  const go = ready && hold && !!id;
  useEffect(() => {
    if (go && id) void restart(id).then(() => setOver(true));
  }, [go, id]);
  return !hold ? null : u.isDownloading || id ? 'updating' : 'asking';
}
export const useOpeningUpdate: (ready: boolean) => 'asking' | 'updating' | null = Platform.OS === 'web' ? () => null : useOpening;

/** Once, at the root. `href`: the screen with its parameters. `overlay`: something is open over it (a tour, a prompt). */
export function useAutoUpdate(path: string, href: string, overlay: () => boolean, goTo: (href: string) => void): void {
  const { id } = usePending();
  const now = useRef({ path, href, overlay, id });
  now.current = { path, href, overlay, id };

  const consider = () => {
    const n = now.current;
    if (n.id && AppState.currentState === 'active' && mayRestart(n.path, busy() || n.overlay())) void restart(n.id, n.href);
  };

  // After such a restart: back to where he was.
  useEffect(() => {
    void (async () => {
      const raw = await AsyncStorage.getItem(BACK_KEY);
      if (!raw) return;
      await AsyncStorage.removeItem(BACK_KEY);
      const { to, at } = JSON.parse(raw) as { to: string; at: number };
      if (Date.now() - at < BACK_WITHIN_MS && now.current.path === '/') goTo(to);
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When it is ready, and at every screen he comes to while it waits.
  useEffect(() => {
    if (!id) return;
    const t = setTimeout(consider, SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, path]);

  useEffect(() => {
    if (!Updates.isEnabled) return;
    let away = false;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') away = true;
      if (s !== 'active' || !away) return;
      away = false;
      if (now.current.id) return consider();
      if (Date.now() - asked < ASK_EVERY_MS) return;
      asked = Date.now();
      void Updates.checkForUpdateAsync()
        .then((r) => (r.isAvailable || r.isRollBackToEmbedded ? Updates.fetchUpdateAsync() : null))
        .catch(() => {});
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The screen as a link: its path, and the parameters that are not already part of it. */
export function hrefOf(path: string, params: Record<string, string | string[] | undefined>): string {
  const parts = path.split('/').map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const q = Object.entries(params).filter((e): e is [string, string] => typeof e[1] === 'string' && !parts.includes(e[1]));
  return q.length ? `${path}?${q.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}` : path;
}
