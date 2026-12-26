/**
 * «التسميع الذكي» on the server (0195): its settings, its usage figures, the improvement
 * reports of who shares them, and the dashboard's side of all three (admins, checked there).
 */
import { supabase } from '@/lib/supabase';

import type { QuranSpan } from './adminQuran';

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown as T;
}

/** The settings as the server gives them: read through `readRemote` (src/tasmee/remote.ts), never trusted as they are. */
export const getTasmeeRemote = () => call<unknown>('tasmee_open');

export type TasmeeTouch = { id: string; /** [day, takes, ayat, words, seconds, stops, failures] */ d: number[][] };
export const sendTasmeeTouch = (p: TasmeeTouch) => call<void>('tasmee_touch', { p });

/** 1 a take · 2 a complaint · 3 listening could not go on. */
export type ShareKind = 1 | 2 | 3;
/** What each means: migration 0196. */
export type ComplaintWhy = 'right' | 'missed' | 'stop' | 'note' | 'slow' | 'deaf' | 'early' | 'voice' | 'crash' | 'other';
export type ShareRow = {
  cid: string; inst: string; kind: ShareKind; day: number;
  model?: string | null; os?: number; ram?: number; app?: string; cfg?: number; late?: number;
  a: number; b: number; ayat: number; words: number; stops: number;
  why?: ComplaintWhy; g?: number; w?: number; word?: string;
  x: Record<string, unknown>;
};
/** false: the server does not want reports now. */
export const sendTasmeeShare = (p: ShareRow) => call<boolean>('tasmee_report', { p });

// ── The dashboard ───────────────────────────────────────────────────────────
export type TasmeeTexts = Partial<Record<'title' | 'body' | 'thanks' | 'ready' | 'stop', string>>;
export type TasmeeOs = 'android' | 'ios';
export type TasmeeConfig = {
  on: boolean; pct: number; ask: boolean; collect: boolean; lenient: 0 | 1 | 2; letters: boolean; madd: boolean;
  /** Words the app never stops at: [ayah 0–6235, word on the page]. */
  skip: [number, number][];
  models: string[]; ram: number; app: string; texts: TasmeeTexts;
  /** Systems it is closed on. Missing in what was saved before 0197: open on both. */
  off?: TasmeeOs[];
};
export type TasmeeSaved = { id: number; at: string; who: string | null; x: TasmeeConfig };
export type TasmeeUsage = {
  users: number; guests: number; back: number; new: number; today: number; d7: number; takes: number; ayat: number; words: number; sec: number; stops: number; fails: number;
  prev: { users: number; takes: number; ayat: number };
  /** [day, users, takes, ayat] */
  series: [number, number, number, number][];
};
export type ReportState = 'new' | 'app' | 'reader' | 'fixed';
export type TasmeeQuality = {
  installs: number; takes: number; ayat: number; words: number; stops: number; fails: number;
  why: Partial<Record<ComplaintWhy, number>>; state: Partial<Record<ReportState, number>>;
  /** [day, ayat, stops, complaints of a wrong stop] */
  series: [number, number, number, number][];
  worst: { g: number; w: number; word: string | null; n: number; who: number }[];
  phones: { model: string; installs: number; takes: number; late: number | null; fails: number; wrong: number }[];
  size: number;
};
export type TasmeeRow = {
  id: number; at: string; inst: string; kind: ShareKind; model: string | null; os: number | null; app: string | null; late: number | null; a: number; b: number;
  ayat: number; words: number; stops: number; why: ComplaintWhy | null; g: number | null; w: number | null; word: string | null; state: ReportState; note: string | null;
  heard: string | null; said: string | null;
};
export type TasmeeFull = Omit<TasmeeRow, 'heard' | 'said'> & { ram: number | null; cfg: number | null; x: Record<string, unknown> };
export type TasmeeFilter = { kind?: string; state?: string; why?: string; model?: string; page: number; size?: number };

export const getTasmeeConfigs = () => call<TasmeeSaved[]>('admin_tasmee_config');
export const setTasmeeConfig = (x: TasmeeConfig, from: number) => call<number>('admin_tasmee_config_set', { p: x, p_from: from });
export const getTasmeeUsage = (s: QuranSpan) => call<TasmeeUsage>('admin_tasmee_usage', { p: s });
export const getTasmeeQuality = (s: QuranSpan) => call<TasmeeQuality>('admin_tasmee_quality', { p: s });
export const getTasmeeReports = (s: QuranSpan, f: TasmeeFilter) => call<{ total: number; rows: TasmeeRow[] }>('admin_tasmee_reports', { p: { ...s, ...f } });
export const getTasmeeOne = (id: number) => call<TasmeeFull | null>('admin_tasmee_one', { p_id: id });
export const markTasmeeReport = (id: number, state: ReportState, note: string | null) => call<void>('admin_tasmee_mark', { p_id: id, p_state: state, p_note: note });
