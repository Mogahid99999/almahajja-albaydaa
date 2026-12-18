/**
 * «القرآن الكريم» in the admin dashboard (0193). Every call is checked on the server
 * (admins only; the dashboard card: staff viewers). Read-only, apart from the
 * content and reciter settings, which the server writes in its log.
 *
 * Days are numbers: days since 1970-01-01, the phone's own day (hifz_events.day).
 */
import { supabase } from '@/lib/supabase';
import type { Json } from '@/types/database.generated';

/** The period and who, as the filters set them. Dates are YYYY-MM-DD, both included. */
export type QuranSpan = { from?: string; to?: string; who?: 'all' | 'reg' | 'guest'; pf?: '' | 'a' | 'i' | 'w' };

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown as T;
}
const span = (s: QuranSpan, more: Record<string, unknown> = {}) => ({ p: { ...s, ...more } as unknown as Json });

export type Kpi = {
  users: number; guests: number; mushaf: number; hifz: number; both: number; opened: number; used: number; started: number; done: number;
  examined: number; listened: number; paired: number; new: number; back: number; days: number; sessions: number; memo: number; revs: number;
  tests: number; random: number; exams: number; nw: number; ks: number; pairs: number; pair_min: number;
};
export type Feat = 'mushaf' | 'opened' | 'started' | 'done' | 'exam' | 'listen' | 'pair';
export type QuranOverview = {
  kpi: Kpi;
  prev: Kpi;
  active: { dau: number; wau: number; mau: number };
  /** [day, users, mushaf, memorization, saved a session] */
  series: [number, number, number, number, number][];
  funnel: { opened: number; started: number; done: number; back: number };
  /** [unique users, user-days] */
  feat: Record<Feat, [number, number]>;
  recent: { user: string; name: string; kind: string; day: number; dur: number | null; at: number; n: number }[];
  fresh: { now: string; last: string | null };
};
export type QuranSummary = {
  total: number; mushaf: number; hifz: number; today: number; d7: number; d30: number; sessions: number; exams: number;
  mushaf_old: { today: number; d7: number; d30: number; total: number };
};
export type StudentRow = { id: string; name: string; email: string | null; f: number; days: number; first: number; last: number; sessions: number; exams: number; nw: number };
export type Seg = 'all' | 'mushaf' | 'hifz' | 'opened' | 'started' | 'done' | 'exam' | 'listen' | 'pair' | 'back7' | 'back30' | 'stopped' | 'plan' | 'noplan';
export type Ranges = [number, number][] | null;
export type ExamBrief = { m: string; t: string | null; n: number; lim: number | null; out: boolean | null; lv: number | string | null; a: number; ok: number; idk: number };
export type RecordRow = {
  id: string; user: string; name: string; kind: string; day: number; dur: number | null; self: number | null; rp: number | null; n: number | null; at: number;
  nw: Ranges; ks: Ranges; pr: Ranges; rm: Ranges; exam: ExamBrief | null;
};
export type PairRow = { id: string; a: string; an: string; b: string; bn: string; st: string; at: string; due: string | null; day: number | null; sec: number | null; why: string | null };
export type Page<T> = { total: number; rows: T[] };
export type QuranUsage = {
  kinds: Record<string, { n: number; users: number; dur: number | null; nw: number; ks: number; pr: number; self: [number, number, number] }>;
  /** [day, memorization, revision, recitation, random places, exams] */
  series: [number, number, number, number, number, number][];
  /** [sura 1–114, new ayat, ayat gone over, students] */
  suras: [number, number, number, number][];
  /** [juz 1–30, students, sessions] */
  juz: [number, number, number][];
  consistency: { users: number; d1: number; d2_6: number; d7: number; avg: number | null };
  plans: { wird: number; cycle: number; goal: number; units: Record<string, number> | null; active: number } | null;
  wards: { n: number; done: number; begun: number };
};
export type QuranExams = {
  kpi: { n: number; users: number; complete: number; partial: number; out: number; timed: number; untimed: number; dur: number | null; dur_timed: number | null;
    dur_untimed: number | null; answered: number | null; ok: number | null; idk: number | null; bad: number | null; none: number | null; avg: number | null };
  modes: Record<string, { n: number; avg: number | null }>;
  /** shape index → [asked, right, «لا أعرف»] */
  shapes: Record<string, [number, number, number]>;
  series: [number, number, number | null][];
  /** [shape, g, x, asked, wrong] */
  worst: [number, number, number, number, number][];
  /** [g, g, asked, wrong] */
  similar: [number, number, number, number][];
  suras: [number, number, number][];
  juz: [number, number, number][];
  levels: Record<string, [number, number | null]>;
  ready: Record<string, [number, number | null]>;
  retry: { n: number; avg: number | null };
};
export type QuranSocial = {
  companions: { on: number; ended: number; asked: number; accepted: number; declined: number; waiting: number };
  goals: { on: number; asked: number; done: number; kinds: Record<string, number> | null };
  pairs: { asked: number; now: number; timed: number; done: number; met: number; declined: number; avg_sec: number | null; max_sec: number | null; why: Record<string, number> | null };
  series: [number, number, number][];
};
export type ReciterSet = { id: string; enabled: boolean | null; name: string | null; sort: number | null; checked: string | null; at: string };
export type LogRow = { at: string; op: string; x: Record<string, unknown>; who: string };
export type QuranReciters = {
  set: ReciterSet[];
  default: string | null;
  use: Record<string, { users: number; sec: number; dl: number; kb: number; err: number }>;
  series: [number, number, number, number][];
  log: LogRow[];
};
export type ContentRow = { kind: 'exam' | 'similar'; key: string; off: boolean; review: 'new' | 'ok' | 'fix'; note: string | null; at: string; who: string };
export type QuranOps = {
  db: number;
  tables: Record<string, [number, number]>;
  growth: { events: number };
  /** [day, ok, failed, average ms] */
  sync: [number, number, number, number | null][];
  sync_users: { with_fail: number };
  audio: { kb: number | null; dl: number | null; err: number | null; sec: number | null };
  last: string | null;
  now: string;
};
export type QuranStudent = {
  first: number | null; last: number | null; days: number; days30: number;
  lastBy: Record<Feat, number | null>;
  mushaf: { first: string; last: string } | null;
  readDays: number;
  /** [day, bits] for the last six months */
  activity: [number, number][];
  kept: { ayat: number; pages: number; suras: number; juz: number; map: number[] };
  /** [week number, sessions, new ayat, ayat gone over] */
  weeks: [number, number, number | null, number | null][];
  counts: Record<string, [number, number | null]>;
  plan: {
    wird: Record<string, unknown> | null;
    cycles: { name: string; unit: string; mode: string; amt: number; days: number; paused: boolean }[];
    goals: number;
    ward: { day: number; st: number } | null;
  };
  exams: {
    n: number; avg: number | null; dur: number | null;
    recent: { id: string; day: number; m: string; t: string | null; n: number; a: number; ok: number; idk: number; dur: number | null; lim: number | null; out: boolean | null }[];
    shapes: Record<string, [number, number]>;
    months: [string, number, number | null][];
  };
  recite: { id: string; kind: string; day: number; dur: number | null; self: number | null; n: number | null; ks: Ranges; pr: Ranges }[];
  pairs: { id: string; mate: string; st: string; at: string; day: number | null; sec: number | null; why: string | null; mine: boolean }[];
  companion: { st: string; since: string | null; mate: string } | null;
  audio: Record<string, [number, number]>;
};

export const getQuranSummary = () => call<QuranSummary>('admin_quran_summary', {});
export const getQuranOverview = (s: QuranSpan) => call<QuranOverview>('admin_quran_overview', span(s));
export const getQuranStudents = (s: QuranSpan, q: { seg: Seg; q?: string; sort?: string; page: number; size?: number }) => call<Page<StudentRow>>('admin_quran_students', span(s, q));
export const getQuranRecords = (s: QuranSpan, q: { kind: string; user?: string; sura?: number; juz?: number; mode?: string; timed?: '0' | '1'; why?: string; page: number; size?: number }) =>
  call<Page<RecordRow | PairRow>>('admin_quran_records', span(s, q));
export const getQuranUsage = (s: QuranSpan) => call<QuranUsage>('admin_quran_usage', span(s));
export const getQuranExams = (s: QuranSpan, mode?: string) => call<QuranExams>('admin_quran_exams', span(s, mode ? { mode } : {}));
export const getQuranSocial = (s: QuranSpan) => call<QuranSocial>('admin_quran_social', span(s));
export const getQuranReciters = (s: QuranSpan) => call<QuranReciters>('admin_quran_reciters', span(s));
export const getQuranOps = (s: QuranSpan) => call<QuranOps>('admin_quran_ops', span(s));
export const getQuranStudent = (id: string) => call<QuranStudent>('admin_quran_student', { p_user: id });
export const getQuranContent = () => call<{ rows: ContentRow[]; log: LogRow[] }>('admin_quran_content', {});
export const setQuranContent = (p: { kind: 'exam' | 'similar'; key: string; off: boolean; review: ContentRow['review']; note?: string | null }) =>
  call<void>('admin_quran_content_set', { p });
export const setQuranReciter = (p: { id: string; enabled: boolean | null; name?: string | null; sort?: number | null; checked?: string | null; default?: boolean }) =>
  call<void>('admin_quran_reciter_set', { p });
