/**
 * «استخدام المصحف»: the mushaf was opened today. Counted with the rest of the
 * Quran's use (src/quran/usage.ts, 0193): at most once a day per phone, guests
 * included through their anonymous session. No page, sura or duration is sent.
 */
import { markQuran, QU } from '@/quran/usage';

export function touchMushafUsage(): void {
  markQuran(QU.MUSHAF);
}
