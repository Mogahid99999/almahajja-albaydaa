/**
 * What the student did, one line each (TRD 4.1), and what the student set up
 * (documents). The state — what is memorized, when it was last reviewed, how
 * far each cycle got — is never stored or synced: fold() works it out.
 */
import type { CycleUnit, Wird } from './plan';
import type { Segs } from './segs';

export type EventKind =
  | 'new'
  | 'review'
  | 'test'
  /** Random places: an activity, no effect on what is memorized or its strength. */
  | 'random'
  /** Memorized before using the app. */
  | 'prior'
  | 'remove'
  /** Done outside the app, recorded without a rating. */
  | 'external'
  /** An exam: an activity, no effect on anything else. */
  | 'quiz';

/** 1 needed the text a lot · 2 stumbled in places · 3 easily · 0 no rating. */
export type SelfRating = 0 | 1 | 2 | 3;

/** One made for the student · for what they need · a ready-made one · similar ayat alone · what went wrong before. */
export type ExamMode = 'new' | 'fit' | 'ready' | 'mt' | 'redo';
/** `t`: which ready-made one. `n`: how many questions it had. `q`: those answered, numbers only (model/exam.ts). `lim`: the minutes allowed, none when untimed. `out`: they ran out. `lv`: the difficulty chosen (1–3, or 'grow'), for the dashboard. How long it took is the event's `dur`. */
export type ExamRecord = { v: 1; m: ExamMode; t?: string; n: number; q: number[][]; lim?: number; out?: true; lv?: 1 | 2 | 3 | 'grow' };
export type QuizAnswer = { a: number; b: number; ty: 'dif' | 'cpl' | 'sur'; ok: boolean };

export type HifzEvent = {
  /** Time-ordered UUID made on the phone; it never changes, and is the order of the day. */
  id: string;
  /** The student's own day, as a day number (1970-01-01 = 0). */
  day: number;
  kind: EventKind;
  /** Newly memorized. */
  nw?: Segs;
  /** Gone over, already memorized. */
  ks?: Segs;
  /** Worked on, not memorized yet. */
  pr?: Segs;
  /** Taken out of what is memorized. */
  rm?: Segs;
  /** The part of the day it was started from: new · near · far · c:<id> · d:<id>. */
  src?: string;
  self?: SelfRating;
  /** Seconds. */
  dur?: number;
  note?: string;
  /** Similar ayat, as recorded before the exams were one. */
  quiz?: QuizAnswer[];
  exam?: ExamRecord;
  /** Times repeated in the session, as the student counted them. */
  rp?: number;
  /** Random places: how many. */
  n?: number;
  edited_at: number;
  deleted?: boolean;
};

/** `from` is the id of a moment (newId()): only events after it count. */
export type WirdDoc = Wird & { posFrom: string };
export type CycleDoc = {
  name: string;
  ranges: Segs;
  any: boolean;
  unit: CycleUnit;
  mode: 'days' | 'amount';
  amt: number;
  days: number;
  wd: number[];
  start: number;
  dup: boolean;
  rep: boolean;
  /** Portions as the student approved them, possibly moved by hand. */
  shares: Segs[];
  /** What was marked as already done when it was made. */
  seen: Segs;
  partial: boolean;
  from: string;
  /** Pauses: [from, to], the last one open while paused. */
  off: [string, string | null][];
  /** «سرد المحفوظ»: its words and icon; `how` is what its portion opens as. */
  sard?: boolean;
  how?: 'review' | 'test';
  /** Times finished before it was last edited. */
  runs?: number;
};
export type DateDoc = { a: number; b: number; d: number; from: string };
export type HifzSetup = {
  wird: WirdDoc | null;
  cycles: Record<string, CycleDoc>;
  dates: Record<string, DateDoc>;
  /** Light return, until this day. */
  ease: number;
};
export const EMPTY_SETUP: HifzSetup = { wird: null, cycles: {}, dates: {}, ease: 0 };

let lastMs = 0;
let seq = 0;
/**
 * A UUIDv7: 48 bits of time, then a counter, then randomness. Two made on one
 * phone always sort in the order they were made.
 */
export function newId(now: number = Date.now(), random: () => number = Math.random): string {
  if (now > lastMs) {
    lastMs = now;
    seq = Math.floor(random() * 0x400);
  } else if (++seq > 0xfff) {
    lastMs++;
    seq = 0;
  }
  const t = lastMs.toString(16).padStart(12, '0');
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(random() * 16).toString(16)).join('');
  const variant = '89ab'[Math.floor(random() * 4)];
  return `${t.slice(0, 8)}-${t.slice(8)}-7${seq.toString(16).padStart(3, '0')}-${variant}${hex(3)}-${hex(12)}`;
}

/** The order things happened in, whatever order they arrived in. */
export const inOrder = (x: HifzEvent, y: HifzEvent): number =>
  x.day - y.day || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
