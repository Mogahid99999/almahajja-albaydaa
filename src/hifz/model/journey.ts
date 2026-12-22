/**
 * «رحلتي مع القرآن»: what is said of the Quran in the student's journey, and
 * when an achievement is reached. All of it is worked out from the record on
 * the phone, so it is the same offline, after a sync and on another phone, and
 * nothing is counted twice. Reading and memorizing are kept apart throughout.
 */
import type { QuranMetric } from '@/api/types';

import type { Doc } from '../db/store';
import type { HifzEvent } from '../engine/events';
import { activeDays, isNew, isReview, regularity, weekdaysAt, weekStart, type WeekdayHistory } from '../engine/metrics';
import { keptOf, type HifzState } from '../engine/plan';
import { weekday } from '../engine/quran';
import { both, faces, size, some, union, type Segs } from '../engine/segs';
import { answersOf, examsOf } from './exam';
import { typeOf } from '../engine/exam';
import { juzSeg } from './words';

const MS = 864e5;
// ── Days the mushaf was read ──
/** One record a month for each phone, a bit for each day: two phones never write over each other. */
export const readKey = (day: number, phone: string): string => `${new Date(day * MS).toISOString().slice(0, 7)}-${phone}`;
export const readBit = (day: number): number => 1 << (new Date(day * MS).getUTCDate() - 1);
export function readDays(docs: ReadonlyMap<string, Doc>): Set<number> {
  const L = new Set<number>();
  for (const d of docs.values()) {
    const bits = d.body;
    if (d.kind !== 'read' || typeof bits !== 'number') continue;
    const first = Date.parse(`${d.key.slice(0, 7)}-01T00:00:00Z`) / MS;
    if (!Number.isInteger(first)) continue;
    for (let i = 0; i < 31; i++) if (bits & (1 << i)) L.add(first + i);
  }
  return L;
}

// ── The days of the plan, as they were ──
/** What the plan's weekdays were, from the first day it was noted. A change leaves the past alone. */
export const weekHistory = (docs: ReadonlyMap<string, Doc>): WeekdayHistory =>
  [...docs.values()].filter((d) => d.kind === 'week' && Array.isArray(d.body)).map((d) => ({ d: Number(d.key), L: d.body as number[] })).sort((x, y) => x.d - y.d);

// ── What is shown ──
/** done: something was recorded · rest: not a day of the plan · open: today, or not come yet · none: passed without a record. */
export type DayMark = 'done' | 'rest' | 'open' | 'none';
export type QuranJourney = {
  /** 0–1 of the Quran, in pages' weight; and of each juz. */
  share: number; pages: number; juz: number[]; wholeJuz: number;
  read: number; memo: number; revs: number; tests: number; exams: number;
  /** Days with the Quran in any way: reading, memorizing, reviewing, an exam. */
  days: number;
  week: { marks: DayMark[]; met: number; due: number; read: number };
  /** Anything of memorization at all; otherwise only reading is spoken of. */
  hifz: boolean;
};
type Facts = { events: readonly HifzEvent[]; docs: ReadonlyMap<string, Doc>; st: HifzState; day: number };

export function quranJourney({ events, docs, st, day }: Facts, plan: readonly number[]): QuranJourney {
  const K = keptOf(st);
  const live = events.filter((e) => !e.deleted);
  const exams = examsOf(events);
  const read = readDays(docs);
  const act = activeDays(events);
  const juz = Array.from({ length: 30 }, (_, i) => size(both(K, [juzSeg(i + 1)])) / size([juzSeg(i + 1)]));
  const w = weekStart(day);
  const H = weekHistory(docs);
  // Nothing was asked for on the days before there was a plan.
  const since = H.length ? H[0].d : day;
  const days: WeekdayHistory = [{ d: 0, L: [] }, ...(H.length ? H : [{ d: day, L: plan }])];
  const r = regularity(events, w, w + 6, days, day);
  const hifz = some(K) || live.some((e) => !e.exam && e.kind !== 'remove');
  const planned = days.some((x) => x.L.length > 0);
  return {
    share: faces(K) / 604, pages: faces(K), juz, wholeJuz: juz.filter((x) => x === 1).length,
    read: read.size, memo: live.filter(isNew).length,
    revs: live.filter((e) => isReview(e) && e.kind !== 'test').length,
    tests: live.filter((e) => e.kind === 'test' || e.kind === 'random').length,
    exams: exams.filter(({ x }) => x.q.length > 0).length,
    days: new Set([...read, ...act, ...exams.map(({ e }) => e.day)]).size,
    hifz,
    week: {
      marks: Array.from({ length: 7 }, (_, i): DayMark => {
        const d = w + i;
        if (hifz ? act.has(d) : read.has(d)) return 'done';
        if (hifz && planned && d >= since && !weekdaysAt(days, d).includes(weekday(d))) return 'rest';
        return d >= day ? 'open' : 'none';
      }),
      met: r.met, due: planned ? Array.from({ length: 7 }, (_, i) => w + i).filter((d) => weekdaysAt(days, d).includes(weekday(d))).length : 0,
      read: Array.from({ length: 7 }, (_, i) => w + i).filter((d) => read.has(d)).length,
    },
  };
}

// ── Achievements ──
/** The plan kept: each day of it, for a week and three days of work at least; or four fifths of it, for thirty days. */
export function planKept(events: readonly HifzEvent[], H: WeekdayHistory, today: number): { week: boolean; month: boolean } {
  const out = { week: false, month: false };
  if (!H.length) return out;
  const A = activeDays(events);
  const from = H[0].d;
  const D = Array.from({ length: Math.max(0, today - from + 1) }, (_, i) => ({ due: weekdaysAt(H, from + i).includes(weekday(from + i)), met: A.has(from + i) }));
  for (let s = 0; s < D.length; s++) {
    if (!D[s].due || !D[s].met) continue;
    for (let i = s, n = 0; !out.week && i < D.length && (!D[i].due || D[i].met); i++) {
      if (D[i].due) n++;
      out.week = n >= 3 && i - s >= 6;
    }
    if (s + 30 > D.length) continue;
    const due = D.slice(s, s + 30).filter((x) => x.due);
    const met = due.filter((x) => x.met).length;
    out.month ||= met >= 4 && met >= 0.8 * due.length;
  }
  return out;
}
/** Better at similar ayat: of the last fifteen answers, three more right than of the first fifteen. */
export function similarBetter(events: readonly HifzEvent[]): boolean {
  const L = events.filter((e) => !e.deleted && e.kind === 'quiz').sort((x, y) => x.day - y.day || (x.id < y.id ? -1 : 1))
    .flatMap((e) => (e.exam ? answersOf(e.exam).filter((a) => typeOf(a.q.k) === 'mt').map((a) => a.ok) : (e.quiz ?? []).map((a) => a.ok)));
  const right = (x: boolean[]) => x.filter(Boolean).length;
  return L.length >= 30 && right(L.slice(-15)) >= right(L.slice(0, 15)) + 3;
}
export type QuranMetrics = Record<QuranMetric, number>;
/** Where each achievement stands. What was recorded, and not a judgement of anyone's memorization. */
export function quranMetrics({ events, docs, st, day }: Facts, sharedDone: number): QuranMetrics {
  const K = keptOf(st);
  const live = events.filter((e) => !e.deleted);
  // A juz that was only marked as memorized before is on the map, and is not an achievement here.
  const made = live.reduce<Segs>((L, e) => (e.kind === 'prior' || !e.nw ? L : union(L, e.nw)), []);
  const kept = planKept(events, weekHistory(docs), day);
  return {
    quran_first: live.some(isNew) ? 1 : 0,
    quran_juz: Array.from({ length: 30 }, (_, i) => juzSeg(i + 1)).filter((j) => size(both(K, [j])) === j[1] - j[0] + 1 && some(both(made, [j]))).length,
    quran_cycle: st.cycles.some((c) => c.runs > 0) ? 1 : 0,
    quran_week: kept.week ? 1 : 0,
    quran_month: kept.month ? 1 : 0,
    quran_exam: examsOf(events).some(({ x }) => /^all\d/.test(x.t ?? '') && x.q.length === x.n) ? 1 : 0,
    quran_similar: similarBetter(events) ? 1 : 0,
    quran_shared: sharedDone > 0 ? 1 : 0,
  };
}
