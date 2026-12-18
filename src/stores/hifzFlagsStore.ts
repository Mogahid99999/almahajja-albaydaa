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
/** What an admin withdrew or changed (0193), applied on the phone without an update. */
export type HifzAdmin = {
  /** Ready-made exams (their id) and similar pairs (pairKey) taken out. */
  off: { exam: string[]; similar: string[] };
  /** Reciters as the admin set them: `on` true counts only for the version `v` that was checked complete. */
  rc: { id: string; on?: boolean; name?: string; sort?: number; v?: string }[];
  rd: string | null;
};
export const NO_ADMIN: HifzAdmin = { off: { exam: [], similar: [] }, rc: [], rd: null };

type HifzFlagsState = AppOpenHifz & { admin: HifzAdmin; setFlags: (flags: AppOpenHifz) => void };

export const useHifzFlagsStore = create<HifzFlagsState>()(
  persist(
    (set, get) => ({
      enabled: false,
      social: false,
      pair: false,
      admin: NO_ADMIN,
      setFlags: ({ enabled, social, pair, admin = NO_ADMIN }) => {
        const now = get();
        if (now.enabled !== enabled || now.social !== social || now.pair !== pair) set({ enabled, social, pair });
        if (JSON.stringify(now.admin) !== JSON.stringify(admin)) set({ admin });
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
