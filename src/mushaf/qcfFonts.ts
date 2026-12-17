/**
 * Per-page mushaf fonts, registered on demand from the verified pack
 * directory: only the page on screen and its neighbours are loaded, never the
 * whole mushaf at once. `set` tells the coloured pack's fonts from the Madinah ones.
 */
import * as Font from 'expo-font';

export type FontSet = 'madinah' | 'tajweed';

const loaded = new Set<string>();
const pending = new Map<string, Promise<void>>();

const pad = (page: number) => String(page).padStart(3, '0');
export const qcfFamily = (page: number, set: FontSet = 'madinah') => `${set === 'tajweed' ? 'QCF4' : 'QCF'}_P${pad(page)}`;
export const isPageFontLoaded = (page: number, set: FontSet = 'madinah') => loaded.has(qcfFamily(page, set));

export function ensurePageFont(packUri: string, page: number, set: FontSet = 'madinah'): Promise<void> {
  const family = qcfFamily(page, set);
  if (loaded.has(family)) return Promise.resolve();
  let p = pending.get(family);
  if (!p) {
    p = Font.loadAsync({ [family]: `${packUri.replace(/\/$/, '')}/p${pad(page)}.ttf` })
      .then(() => {
        loaded.add(family);
      })
      .finally(() => pending.delete(family));
    pending.set(family, p);
  }
  return p;
}
