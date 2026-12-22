/** «القرآن الكريم» usage (0193): one call, the phone's days and listening since the last one. */
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database.generated';

export type QuranTouch = {
  id: string;
  pf: 'a' | 'i' | 'w';
  /** [day, bits, syncs ok, syncs failed, their ms]. */
  d: [number, number, number, number, number][];
  /** [day, reciter, seconds, files, KB, errors]. */
  a: [number, string, number, number, number, number][];
};

export async function sendQuranTouch(p: QuranTouch): Promise<void> {
  const { error } = await supabase.rpc('quran_touch' as never, { p: p as unknown as Json } as never);
  if (error) throw error;
}
