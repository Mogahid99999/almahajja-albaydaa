/** The page's looks in the module: the Madinah print or its coloured twin once the files are on the phone, the simplified script otherwise. */
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import { HAFS_FAMILY } from '@/components/mushaf/MushafPage';
import { madinahPack, tajweedPack, type GlyphIndex } from '@/mushaf/pack';
import type { FontSet } from '@/mushaf/qcfFonts';

import { useHifz } from '../store';

export const useHafsFont = (): boolean => useFonts({ [HAFS_FAMILY]: require('../../../assets/fonts/UthmanicHafs_V22.ttf') })[0];

type Pack = typeof madinahPack;
/** One downloaded set of pages: its glyphs once it is wanted and whole. */
function usePack(pack: Pack, want: boolean) {
  const ready = pack.usePackStore((s) => s.status.state) === 'ready';
  const [glyphs, setGlyphs] = useState<GlyphIndex | null>(pack.cachedGlyphIndex);
  useEffect(() => void pack.initPack(), [pack]);
  useEffect(() => {
    if (!ready || !want) return;
    let alive = true;
    pack.loadGlyphIndex().then((g) => alive && setGlyphs(g), () => {});
    return () => {
      alive = false;
    };
  }, [pack, ready, want]);
  return want && ready && glyphs ? { glyphs, packUri: pack.activePackUri() } : null;
}

/** Until the coloured pages are on the phone, a student who chose them reads the Madinah print. */
export function useMushaf(): { mode: 'print' | 'simple'; glyphs: GlyphIndex | null; packUri: string | null; fontSet: FontSet } {
  const want = useHifz((s) => s.prefs.mushaf);
  const tajweed = usePack(tajweedPack, want === 'tajweed');
  const madinah = usePack(madinahPack, want !== 'simple');
  if (tajweed) return { mode: 'print', ...tajweed, fontSet: 'tajweed' };
  return { mode: madinah ? 'print' : 'simple', glyphs: null, packUri: null, ...madinah, fontSet: 'madinah' };
}
