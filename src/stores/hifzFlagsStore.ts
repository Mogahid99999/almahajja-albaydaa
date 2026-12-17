import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { AppOpenHifz } from '@/api/appOpen';

/**
 * Rollout flags of the memorization module (0187), as app_open last answered
 * them. Persisted, so the module does not vanish offline. Everything is off
 * until the server says otherwise. These only hide screens: what needs
 * protecting is checked again on the server.
 */
type HifzFlagsState = AppOpenHifz & { setFlags: (flags: AppOpenHifz) => void };

export const useHifzFlagsStore = create<HifzFlagsState>()(
  persist(
    (set, get) => ({
      enabled: false,
      social: false,
      pair: false,
      setFlags: ({ enabled, social, pair }) => {
        const now = get();
        if (now.enabled !== enabled || now.social !== social || now.pair !== pair) set({ enabled, social, pair });
      },
    }),
    { name: 'riwaq-hifz-flags', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

let onRev: ((rev: number) => void) | null = null;
/** app_open said how far the server is. The module listens while it is open; a light link, so that the boot path does not load it. */
export const hifzRevSeen = (rev: number): void => onRev?.(rev);
export const listenForHifzRev = (f: ((rev: number) => void) | null): void => {
  onRev = f;
};
