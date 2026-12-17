/** The page's looks in the module: the Madinah print once its files are on the phone, the simplified script otherwise. */
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';

import { HAFS_FAMILY } from '@/components/mushaf/MushafPage';
import { activePackUri, cachedGlyphIndex, initPack, loadGlyphIndex, usePackStore, type GlyphIndex } from '@/mushaf/pack';

import { useHifz } from '../store';

export const useHafsFont = (): boolean => useFonts({ [HAFS_FAMILY]: require('../../../assets/fonts/UthmanicHafs_V22.ttf') })[0];

export function useMushaf(): { mode: 'print' | 'simple'; glyphs: GlyphIndex | null; packUri: string | null } {
  const want = useHifz((s) => s.prefs.mushaf) === 'print';
  const ready = usePackStore((s) => s.status.state) === 'ready';
  const [glyphs, setGlyphs] = useState<GlyphIndex | null>(cachedGlyphIndex);
  useEffect(() => void initPack(), []);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    loadGlyphIndex().then((g) => alive && setGlyphs(g), () => {});
    return () => {
      alive = false;
    };
  }, [ready]);
  return { mode: want && ready && glyphs ? 'print' : 'simple', glyphs, packUri: activePackUri() };
}
