/**
 * When the exchange with the server happens (TRD 6.2): soon after something was
 * done, when the connection comes back, when the app is opened with something
 * waiting, and when app_open says another phone was ahead. Nothing runs on a
 * clock while there is nothing to send. Guests are never sent.
 */
import { noteSync } from '@/quran/usage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { HifzRefused, hifzSync } from '@/api/hifz';
import { onReconnect } from '@/lib/connectivity';
import { listenForHifzRev } from '@/stores/hifzFlagsStore';

import type { SyncFacts } from '../db/sync';
import { deleteHifz, exchange, keepNote, onWrite, readNote, readSyncFacts, takeWork, useHifz, workIn } from '../store';

export const TIMEOUT_MS = 20_000;
export const RETRY_MIN = [1, 5, 15] as const;
/** A session writes several times as it ends: they go out together. */
export const SETTLE_MS = 2_000;
const MAX_ROUNDS = 60;

type SyncState = SyncFacts & {
  /** off: a guest, or the module is not open. */
  state: 'off' | 'idle' | 'busy' | 'failed';
  /** A guest's work waiting for the question «add it to your account?». */
  offer: { uid: string; n: number } | null;
};
const NONE: SyncState = { state: 'off', offer: null, pending: 0, refused: 0, rev: null, last: null };
export const useHifzSync = create<SyncState>(() => NONE);
const set = useHifzSync.setState;

let account: string | null = null;
let running: Promise<boolean> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let stops: (() => void)[] = [];

const isOpen = () => !!account && useHifz.getState().uid === account && useHifz.getState().status === 'ready';
async function look(): Promise<SyncFacts | null> {
  const f = await readSyncFacts().catch(() => null);
  if (f) set(f);
  return f;
}
function later(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow();
  }, ms);
}

/** Bounded as a whole: reading the session before the request has hung before (outbox.ts). */
function send(...[uid, batch]: Parameters<Parameters<typeof exchange>[0]>) {
  const stop = new AbortController();
  let t: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => {
    t = setTimeout(() => {
      stop.abort();
      no(new Error('hifz: timed out'));
    }, TIMEOUT_MS);
  });
  const t0 = Date.now();
  return Promise.race([hifzSync(uid, batch, stop.signal), late])
    .then(
      (x) => (noteSync(true, Date.now() - t0), x),
      (e) => {
        if (!(e instanceof HifzRefused)) noteSync(false, 0);
        throw e;
      },
    )
    .finally(() => clearTimeout(t));
}

async function run(): Promise<boolean> {
  const who = account;
  set({ state: 'busy' });
  try {
    for (let i = 0; i < MAX_ROUNDS; i++) {
      if (!isOpen() || account !== who) return false;
      const { more } = await exchange(send);
      const f = await look();
      if (!more && !f?.pending) break;
    }
    failures = 0;
    if (account === who) set({ state: 'idle' });
    return true;
  } catch (e) {
    if (account !== who) return false;
    await look();
    set({ state: 'failed' });
    // Refused by the rules: asking again in a minute changes nothing. The next opening of the app does.
    if (!(e instanceof HifzRefused)) later(RETRY_MIN[Math.min(failures++, RETRY_MIN.length - 1)] * 60_000);
    return false;
  }
}
/** Send what waits and fetch what is new. One at a time. True when all of it went through. */
export function syncNow(): Promise<boolean> {
  if (!isOpen()) return Promise.resolve(false);
  if (timer) clearTimeout(timer);
  timer = null;
  const who = account;
  running ??= run().finally(() => {
    running = null;
    // Another account came in meanwhile, and was given this one's round to wait for.
    if (account && account !== who) void syncIfNeeded();
  });
  return running;
}
const syncIfNeeded = async (): Promise<void> => {
  if (!isOpen()) return;
  const f = await look();
  if (f && (f.pending || f.rev === null)) await syncNow();
};

export function stopSync(): void {
  account = null;
  failures = 0;
  if (timer) clearTimeout(timer);
  timer = null;
  stops.forEach((f) => f());
  stops = [];
  listenForHifzRev(null);
  set(NONE);
}

/** The guest this phone last worked for, until that guest has an account. */
const GUEST_KEY = 'hifz-guest';
/** The open file's account, each time it is known or changes: a guest, or a student. */
export async function noteAccount(uid: string, guest: boolean): Promise<void> {
  if (guest) {
    stopSync();
    await AsyncStorage.setItem(GUEST_KEY, uid).catch(() => {});
    return;
  }
  if (account === uid) return;
  stopSync();
  account = uid;
  set({ state: 'idle' });
  let wasActive = true;
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active' && !wasActive) void syncIfNeeded();
    wasActive = s === 'active';
  });
  stops = [
    onWrite(() => {
      void look();
      later(SETTLE_MS);
    }),
    onReconnect(() => void syncIfNeeded()),
    () => sub.remove(),
  ];
  listenForHifzRev((rev) => {
    const mine = useHifzSync.getState().rev;
    if (mine === null || rev !== mine) void syncNow();
  });
  void syncIfNeeded();
  await lookForGuest(uid).catch((e) => console.warn('hifz: guest', e));
}

async function lookForGuest(uid: string): Promise<void> {
  const g = await AsyncStorage.getItem(GUEST_KEY);
  if (!g) return;
  // The guest became this very account: there is no one to ask about.
  if (g === uid) return void (await AsyncStorage.removeItem(GUEST_KEY));
  const n = await workIn(g);
  if (!n || (await readNote(`guest:${g}`)) === String(n) || account !== uid) return;
  set({ offer: { uid: g, n } });
}
/** The guest has an account now: what they did is theirs, and is offered to nobody else. */
export const forgetGuest = (): Promise<void> => AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
export async function answerOffer(yes: boolean): Promise<void> {
  const { offer } = useHifzSync.getState();
  if (!offer) return;
  set({ offer: null });
  if (yes) await takeWork(offer.uid);
  // Not asked again unless the guest did more since.
  else await keepNote(`guest:${offer.uid}`, String(offer.n));
}

/** The account was deleted: its file goes with it. Recordings stay in the student's own folder. */
export async function forgetAccount(uid: string): Promise<void> {
  if (account === uid) stopSync();
  await forgetGuest();
  await deleteHifz(uid).catch(() => {});
}

/** Before signing out: a short try. How many things are still only on this phone. */
export async function lastCall(ms = 5_000): Promise<number> {
  if (!isOpen()) return 0;
  const f = await look();
  if (!f?.pending) return 0;
  let t: ReturnType<typeof setTimeout>;
  await Promise.race([syncNow(), new Promise((r) => (t = setTimeout(r, ms)))]).finally(() => clearTimeout(t));
  return (await look())?.pending ?? 0;
}
