/**
 * The engine's files are large and come once. Students whose connection was cut meanwhile were sent
 * back to the start each time, and some pressed again and again, or never came through (reports of
 * 2026-12-26). The download goes on from where it stopped, so it is simply asked for again: when
 * there is a connection once more, or after a moment where the phone thinks there is one.
 */
import { onlineManager } from '@tanstack/react-query';

export const isCut = (e: unknown): boolean => /download|network|not on this device/i.test(String((e as { message?: unknown } | null)?.message ?? e)) && !/attestation_required|integrity_failed/i.test(String((e as { message?: unknown } | null)?.message ?? e));

/** Waits before asking again while the phone says it is connected. */
const AGAIN_MS = [2000, 5000, 10_000, 15_000];
/** An attempt that lasted this long was getting somewhere: the waits begin anew. */
const GOING_MS = 20_000;
/** The longest wait for a connection before he is told. */
export const OFFLINE_MS = 120_000;
const LOOK_MS = 500;

/** `alive`: the student is still waiting for it. `waiting`: told when there is a wait for a connection, and when it is over. */
export async function throughCuts<T>(ask: () => Promise<T>, alive: () => boolean, waiting: (on: boolean) => void): Promise<T> {
  for (let n = 0; ; n++) {
    const from = Date.now();
    try {
      const r = await ask();
      waiting(false);
      return r;
    } catch (e) {
      if (!isCut(e) || !alive()) throw e;
      if (Date.now() - from > GOING_MS) n = 0;
      if (n >= AGAIN_MS.length) throw e;
      waiting(true);
      const cutAt = Date.now();
      const until = cutAt + AGAIN_MS[n];
      while (Date.now() < until || !onlineManager.isOnline()) {
        if (Date.now() - cutAt > OFFLINE_MS) throw e;
        await new Promise((r) => setTimeout(r, LOOK_MS));
        if (!alive()) throw e;
      }
      waiting(false);
    }
  }
}
