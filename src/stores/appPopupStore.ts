import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { fetchNextPopup, sendPopupDone, type Popup } from '@/api/popups';

/**
 * Admin popups (0194) on the phone. The popup stays until the person closes it
 * or presses a button; that answer is kept on the phone first, so an offline
 * answer is not asked again and reaches the server on the next opening.
 */
const DONE_KEY = 'riwaq-popups-done'; // { [popupId]: action } not yet confirmed by the server

type Pending = Record<string, number>;

async function readPending(): Promise<Pending> {
  try {
    const raw = await AsyncStorage.getItem(DONE_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === 'object' ? (v as Pending) : {};
  } catch {
    return {};
  }
}

async function writePending(p: Pending) {
  try {
    await AsyncStorage.setItem(DONE_KEY, JSON.stringify(p));
  } catch {
    // Non-fatal.
  }
}

async function flushPending(): Promise<Pending> {
  const pending = await readPending();
  let changed = false;
  for (const [id, action] of Object.entries(pending)) {
    try {
      await sendPopupDone(id, action);
      delete pending[id];
      changed = true;
    } catch {
      // Still offline: try again next time.
    }
  }
  if (changed) await writePending(pending);
  return pending;
}

type AppPopupState = {
  popup: Popup | null;
  /** Ask the server for the next unanswered popup (sends any offline answers first). */
  check: () => Promise<void>;
  /** 0 = closed, 1..3 = button. Hides it at once; the server hears when it can. */
  answer: (action: number) => Promise<void>;
};

let checking = false;

export const useAppPopupStore = create<AppPopupState>((set, get) => ({
  popup: null,
  check: async () => {
    if (checking || get().popup) return;
    checking = true;
    try {
      const pending = await flushPending();
      const next = await fetchNextPopup();
      if (next && pending[next.id] == null) set({ popup: next });
    } catch {
      // Offline or signed out: nothing to show.
    } finally {
      checking = false;
    }
  },
  answer: async (action) => {
    const popup = get().popup;
    if (!popup) return;
    set({ popup: null });
    const pending = await readPending();
    pending[popup.id] = action;
    await writePending(pending);
    await flushPending();
  },
}));

/** True while a popup is on screen — other prompts (rating, store review) wait. */
export function appPopupPending(): boolean {
  return !!useAppPopupStore.getState().popup;
}
