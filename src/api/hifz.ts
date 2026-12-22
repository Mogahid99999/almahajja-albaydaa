/** The memorization module's one call (0188): this phone's changes out, the other phones' changes in. */
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database.generated';

import type { Batch, Reply } from '@/hifz/db/sync';
import type { SocialAsk, SocialReply } from '@/hifz/social/types';

/** Not now and not by trying again soon: a guest, the module is off, or another account signed in. */
export class HifzRefused extends Error {}

export async function hifzSync(uid: string, b: Batch, signal?: AbortSignal): Promise<Reply> {
  const call = supabase.rpc('hifz_sync', { p: { uid, rev: b.rev, now: b.now, events: b.events, docs: b.docs } as unknown as Json });
  const { data, error } = await (signal ? call.abortSignal(signal) : call);
  if (error) throw error.code === '42501' ? new HifzRefused(error.message) : error;
  return data as unknown as Reply;
}

/** «معًا» (0190): what was done towards others out, everything its screens show in. */
export async function hifzSocial(p: SocialAsk, signal?: AbortSignal): Promise<SocialReply> {
  const call = supabase.rpc('hifz_social', { p: p as unknown as Json });
  const { data, error } = await (signal ? call.abortSignal(signal) : call);
  if (error) throw error.code === '42501' ? new HifzRefused(error.message) : error;
  return data as unknown as SocialReply;
}
/** Students of the same gender by name, who have no Quran companion: 20 at most. */
export async function searchCompanions(q: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.rpc('quran_companion_search', { p_q: q });
  if (error) throw error;
  return (data ?? []) as { id: string; name: string }[];
}
