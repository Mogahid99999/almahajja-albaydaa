import type { Db } from './types';

/** Memorization is for the phone app; the web build only carries the admin. */
export const openHifzDb = (_uid: string): Promise<Db> => Promise.reject(new Error('hifz: not on the web'));
export const deleteHifzDb = (_uid: string): Promise<void> => Promise.resolve();
