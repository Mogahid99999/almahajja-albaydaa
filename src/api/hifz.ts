/** The memorization module's one call (0188): this phone's changes out, the other phones' changes in. */
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database.generated';

import type { Batch, Reply } from '@/hifz/db/sync';

/** Not now and not by trying again soon: a guest, the module is off, or another account signed in. */
export class HifzRefused extends Error {}

export async function hifzSync(uid: string, b: Batch, signal?: AbortSignal): Promise<Reply> {
  const call = supabase.rpc('hifz_sync', { p: { uid, rev: b.rev, now: b.now, events: b.events, docs: b.docs } as unknown as Json });
  const { data, error } = await (signal ? call.abortSignal(signal) : call);
  if (error) throw error.code === '42501' ? new HifzRefused(error.message) : error;
  return data as unknown as Reply;
}
