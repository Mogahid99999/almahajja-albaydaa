/**
 * The Quran achievements: noticed on the phone whenever the record changes,
 * kept with the rest of the student's badges. The server's one row for each and
 * its one-time claim keep them from being given or celebrated twice, whatever
 * the phone, the sync or the connection.
 */
import { onlineManager } from '@tanstack/react-query';
import { useMemo } from 'react';

import { awardBadges } from '@/api/journey';
import type { Badge, QuranMetric } from '@/api/types';
import { badgeCelebration, BADGES } from '@/constants/badges';
import { queryKeys } from '@/constants/queryKeys';
import { onReconnect } from '@/lib/connectivity';
import { queryClient } from '@/lib/queryClient';
import { celebrate } from '@/stores/celebrationStore';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';

import { newId } from './engine/events';
import { planWeekdays } from './engine/metrics';
import { quranMetrics, readBit, readKey, weekHistory, type QuranMetrics } from './model/journey';
import { dayOf } from './model/words';
import { useSocial } from './social';
import { goalDone } from './social/words';
import { act, keepNote, readNote, setDoc, useHifz } from './store';

const QURAN = BADGES.filter((b) => b.category === 'quran');
const shared = () => (useSocial.getState().snap?.goals ?? []).filter(goalDone).length;
export const reachedOf = (m: QuranMetrics) => QURAN.filter((b) => m[b.metric as QuranMetric] >= b.threshold);

/** The mushaf was read today. One small record a month; a page, a sura or a count is not kept. */
let phone: string | null = null;
export async function noteReading(): Promise<void> {
  if (useHifz.getState().status !== 'ready') return;
  phone ??= await readNote('phone');
  if (!phone) await keepNote('phone', (phone = newId().slice(-8)));
  const day = dayOf(new Date());
  const key = readKey(day, phone);
  const was = Number(useHifz.getState().docs.get(`read:${key}`)?.body ?? 0);
  if (!(was & readBit(day))) await act(setDoc('read', key, was | readBit(day)));
}
/** The plan's days are noted when they change, so that a day of rest then is not asked about later. */
async function noteWeek(): Promise<void> {
  const { docs, st, day } = useHifz.getState();
  const L = planWeekdays(st);
  const H = weekHistory(docs);
  if (String(H.length ? H[H.length - 1].L : '') !== String(L)) await act(setDoc('week', String(day), L));
}

let who: string | null = null;
let stops: (() => void)[] = [];
let wait: ReturnType<typeof setTimeout> | null = null;
const WAIT_MS = 2500;
export async function checkBadges(): Promise<void> {
  const me = who;
  const h = useHifz.getState();
  if (!me || h.status !== 'ready' || h.uid !== me) return;
  await noteWeek();
  if (!onlineManager.isOnline()) return;
  const sure = new Set((await readNote('badges'))?.split(',') ?? []);
  const L = reachedOf(quranMetrics(useHifz.getState(), shared()));
  if (who !== me || L.every((b) => sure.has(b.key))) return;
  const newly = await awardBadges(L);
  if (who !== me) return;
  await keepNote('badges', [...new Set([...sure, ...L.map((b) => b.key)])].filter(Boolean).join(','));
  if (!newly.length) return;
  void queryClient.invalidateQueries({ queryKey: queryKeys.badges });
  for (const b of newly) void celebrate(badgeCelebration(b)).catch(() => {});
}
const soon = () => {
  if (wait) clearTimeout(wait);
  wait = setTimeout(() => void checkBadges().catch(() => { /* asked again at the next change, connection or launch */ }), WAIT_MS);
};
export function startBadges(uid: string): void {
  if (who === uid) return;
  stopBadges();
  who = uid;
  stops = [
    useHifz.subscribe((s, was) => void ((s.events !== was.events || s.docs !== was.docs || s.day !== was.day || s.status !== was.status) && soon())),
    useSocial.subscribe((s, was) => void (s.snap?.goals !== was.snap?.goals && soon())),
    onReconnect(soon),
  ];
  soon();
}
export function stopBadges(): void {
  who = null;
  phone = null;
  if (wait) clearTimeout(wait);
  wait = null;
  stops.forEach((f) => f());
  stops = [];
}

/** The badges as this phone sees them: the Quran ones with where they stand, or not at all while the module is off. */
export function withQuran(L: Badge[], m: QuranMetrics | null): Badge[] {
  if (!m) return L.filter((b) => b.category !== 'quran');
  return L.map((b) => {
    if (b.category !== 'quran') return b;
    const progress = m[b.metric as QuranMetric];
    return { ...b, progress, earned: b.earned || progress >= b.threshold };
  });
}
export function useQuranMetrics(): QuranMetrics | null {
  const on = useHifzFlagsStore((s) => s.enabled);
  const { status, events, docs, st, day } = useHifz();
  const goals = useSocial((s) => s.snap?.goals);
  return useMemo(() => (on && status === 'ready' ? quranMetrics({ events, docs, st, day }, (goals ?? []).filter(goalDone).length) : null), [on, status, events, docs, st, day, goals]);
}
