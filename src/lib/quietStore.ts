/**
 * Nothing is redrawn while the app is behind another or the screen is off (Android).
 *
 * There, React Native stops putting changes on the screen but keeps every one of them, and does them
 * all in one go when the app is back. A live or a lecture heard for an hour with the phone locked left
 * thousands (each second of the position, each speaker, each reaction): the app then hung on return
 * (ANR «input dispatching timed out») or ran out of memory before it. Play Console, build 1.2.0, on the
 * nights of the long lives.
 *
 * What is heard goes on as before: `getState`, `setState` and `subscribe` of a store are untouched, and
 * only what components read through the hook stands still, then moves to the present on return.
 */
import { AppState, Platform } from 'react-native';
import { type StoreApi, type UseBoundStore, useStore } from 'zustand';

let hidden = false;
const onHide = new Set<() => void>();
const onShow = new Set<() => void>();

/** The app is not on the screen: a redraw now would only wait in memory. */
export const isHidden = (): boolean => hidden;

/** Exported for the test; the app goes through AppState below. */
export function setHidden(next: boolean): void {
  if (next === hidden) return;
  if (next) onHide.forEach((f) => f()); // the last picture is taken before anything stands still
  hidden = next;
  if (!next) onShow.forEach((f) => f());
}
if (Platform.OS === 'android') AppState.addEventListener?.('change', (s) => setHidden(s === 'background'));

/** The same store, whose components stand still while the app is hidden. */
export function quiet<S extends UseBoundStore<StoreApi<any>>>(store: S): S {
  type T = ReturnType<S['getState']>;
  let still: T = store.getState();
  onHide.add(() => {
    still = store.getState();
  });
  const seen: StoreApi<T> = {
    ...store,
    getState: () => (hidden ? still : store.getState()),
    subscribe: (f) => {
      const off = store.subscribe((now, was) => {
        if (!hidden) f(now, was);
      });
      const back = () => f(store.getState(), still);
      onShow.add(back);
      return () => {
        off();
        onShow.delete(back);
      };
    },
  };
  const use = (pick?: (s: T) => unknown) => useStore(seen, pick ?? ((s: T) => s));
  return Object.assign(use, store) as unknown as S;
}

/** setInterval for a clock on the screen: it does not tick while nobody sees it, and is right at once on return. */
export function everyWhileSeen(f: () => void, ms: number): () => void {
  const t = setInterval(() => {
    if (!hidden) f();
  }, ms);
  onShow.add(f);
  return () => {
    clearInterval(t);
    onShow.delete(f);
  };
}
