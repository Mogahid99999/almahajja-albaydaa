/**
 * Failures of the app itself, for the improvement reports of who agreed to them (share.ts): the
 * error and its place in the code, and the take under way when it happened — without it a failure
 * of the follower could not be tried again. Also how Android ended the app when that was a fault.
 * Nothing is caught instead of the app: what it did with an error before, it still does.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { quranLabTasmee as ql } from '../../modules/quranlab-tasmee';

import { loadShare, shareCrash } from './share';

/** The take under way, told by the listening hook; null when there is none. */
export const during: { take: (() => { a: number; b: number; x: Record<string, unknown> } | null) | null } = { take: null };

const A_RUN = 5;
/** Android's ApplicationExitInfo: a crash (4), one in native code (5), not answering (6), failing to start (7). */
const FAULTS = new Set([4, 5, 6, 7]);
const KEY = 'tasmee-exits';

/** Pure: an error's words without what may be the student's own (an address, a number, a key). */
export const scrub = (s: string): string =>
  s.replace(/\S+@\S+\.\S+/g, '<email>').replace(/https?:\/\/\S+/g, '<url>').replace(/[A-Za-z0-9_-]{32,}/g, '<key>').replace(/\+?\d{7,}/g, '<number>');

type Handler = (e: unknown, fatal?: boolean) => void;
let begun = false;
export function watchCrashes(): void {
  if (begun) return;
  begun = true;
  try {
    const eu = (globalThis as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } }).ErrorUtils;
    if (eu) {
      const before = eu.getGlobalHandler();
      const told = new Set<string>();
      eu.setGlobalHandler((e, fatal) => {
        try {
          const x = e as { message?: unknown; stack?: unknown } | null;
          const said = scrub(String(x?.message ?? e)).slice(0, 300);
          if (told.size < A_RUN && !told.has(said)) {
            told.add(said);
            const t = during.take?.() ?? null;
            // A stack repeats the message on its first line.
            const stack = String(x?.stack ?? '').split('\n').filter((l) => /^\s*at |@/.test(l)).join('\n').slice(0, 4000);
            shareCrash(t?.a ?? 0, t?.b ?? 0, { said, stack, fatal: !!fatal, ...(t ? { of: t.x } : null) });
          }
        } catch {
          // The report is lost; the app goes on as it would have.
        }
        before(e, fatal);
      });
    }
  } catch {
    // Without the handler the takes are still told.
  }
  void exits();
}

async function exits(): Promise<void> {
  try {
    const all = ql?.lastExits?.() ?? [];
    if (!all.length) return;
    await loadShare();
    const kept = await AsyncStorage.getItem(KEY);
    const seen = Number(kept) || 0;
    // The first time only marks the place: what happened before it is not told.
    if (kept !== null) for (const e of all) if (e.at > seen && FAULTS.has(e.reason)) shareCrash(0, 0, { said: scrub(e.text ?? '').slice(0, 300), exit: e.reason, status: e.status, front: e.importance <= 125, mb: Math.round(e.pssKb / 1024), at: e.at });
    const last = Math.max(seen, ...all.map((e) => e.at));
    if (kept === null || last > seen) await AsyncStorage.setItem(KEY, String(last));
  } catch {
    // Not every phone tells how it ended the app.
  }
}
/** Tests only. */
export const resetCrashes = (): void => { begun = false; during.take = null; };
