/** The live recitation between companions (0192): asking, answering and the receipt of one that ended; and the admin's page of it. */
import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from '@/lib/supabase';

import { HifzRefused } from './hifz';

const TIMEOUT_MS = 15_000;
async function call<T>(name: string, body: object): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => {
    t = setTimeout(() => no(new Error('hifz: timed out')), TIMEOUT_MS);
  });
  const { data, error } = await Promise.race([supabase.functions.invoke(name, { body }), late]).finally(() => clearTimeout(t));
  if (error) throw error instanceof FunctionsHttpError && [400, 403].includes((error.context as Response).status) ? new HifzRefused(String((error.context as Response).status)) : error;
  return data as T;
}

/** gone: no longer so · his: the companion has just asked, `id` is theirs · limit: enough for today. */
export type PairReply = { id: string; ticket: string; ws: string } | { why: 'gone' | 'his' | 'limit' | null; id?: string };
export const pairAsk = (id: string, c: string, first: boolean) => call<PairReply>('pair-session', { op: 'ask', id, c, first });
/** `yes`: I answer what they asked. `again`: what was given to me is no longer good. */
export const pairTicket = (op: 'yes' | 'again', id: string) => call<PairReply>('pair-session', { op, id });
export const pairNo = (id: string) => call<PairReply>('pair-session', { op: 'no', id });
export const pairOff = (id: string) => call<PairReply>('pair-session', { op: 'off', id });
export const pairFinish = (receipt: string) => call<{ ok: boolean }>('pair-session', { op: 'finish', receipt });

// ── The admin ──
export type PairWindow = { from: number; to: number };
export type PairSettings = { on: boolean; msg: string; cap: number; windows: PairWindow[]; big: string[] };
export type PairView = {
  now: number; why: string; set: PairSettings; /** Seats now, perhaps fewer than set. */ cap: number; cut: number; on: number; queue: number;
  cpu: number; reason: string; lecture: boolean; soon: { id: string; at: number; title?: string; people: number }[]; /** When the emergency cut falls, 0: none. */ kill: number;
};
export type PairAdmin = { view?: PairView; error?: 'down'; /** `at` in seconds. */ log: { at: number; op: string; x: Record<string, unknown>; who: string }[] };
export const pairAdmin = (body: { op: 'get' } | { op: 'set'; set: Partial<PairSettings> } | { op: 'kill'; reason: string }) => call<PairAdmin>('pair-admin', body);
