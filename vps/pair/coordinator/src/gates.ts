// The gates before every session, in the order the owner approved. The first
// that refuses is the reason the pair reads.

import type { Numbers, Settings } from './settings.js';

/** '' go · pace: only the time between two · the rest is told to the pair */
export type Why = '' | 'off' | 'live' | 'cool' | 'soon' | 'full' | 'busy' | 'pace';

/** A lecture on the weekly schedule: when (ms), and how many are expected. */
export interface Lecture {
  id: string;
  at: number;
  people: number;
}

export interface GateIn {
  now: number;
  set: Settings;
  k: Numbers;
  cap: number; // after what bad sound took away
  lecture: { on: boolean; known: number; gone: number }; // last answer, and when the last one ended
  soon: Lecture[];
  ends: number[]; // when each running session ends at the latest
  pace: number; // from the load: 0 = no
  last: number; // when the last one began
}

/** How many sessions may run into a lecture of so many people. */
export function mayOverlap(people: number, k: Numbers): number {
  return Math.max(0, Math.floor((k.cores * 0.8 - 0.35 - 0.37 - 0.0112 * 1.25 * people) / k.perSession));
}

export const closed = (set: Settings, now: number): boolean => !set.on || set.windows.some((w) => now >= w.from && now < w.to);

export function gate(i: GateIn): Why {
  const { now, k, set } = i;
  if (closed(set, now)) return 'off';
  if (i.lecture.on) return 'live';
  if (!i.lecture.known || now - i.lecture.known > k.lectureLost) return 'busy'; // not known: as if there were one
  if (i.lecture.gone && now - i.lecture.gone < k.afterLecture) return 'cool';
  for (const l of i.soon) {
    if (now + k.session <= l.at || now >= l.at + k.late) continue;
    const may = set.big.includes(l.id) ? 0 : mayOverlap(l.people, k);
    if (i.ends.filter((e) => e > l.at).length >= may) return 'soon';
  }
  if (i.ends.length >= i.cap) return 'full';
  if (!i.pace) return 'busy';
  if (now - i.last < i.pace) return 'pace';
  return '';
}
