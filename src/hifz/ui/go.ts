/** Moving between the module's screens, and what one screen hands the next. */
import { markQuran, QU } from '@/quran/usage';
import { router } from 'expo-router';

import type { PlanItem } from '../engine/plan';
import type { Seg, Segs } from '../engine/segs';
import type { PickFor, Start } from '../model/picker';
import { newMark, repKind, type Mark } from '../model/session';
import { useHifz } from '../store';
import { itemStart } from './names';

type Route = Parameters<typeof router.push>[0];
const route = (path: string, params: Record<string, string> = {}) => ({ pathname: `/(student)/hifz${path && `/${path}`}`, params }) as unknown as Route;
export const to = (path: string, params?: Record<string, string>): void => router.push(route(path, params));
export const swapTo = (path: string, params?: Record<string, string>): void => router.replace(route(path, params));
export const home = (tab = 'now'): void => router.dismissTo(route('', { t: tab }));
export const leave = (): void => (router.canGoBack() ? router.back() : router.replace(route('')));

// ── A session ──
let next: Mark | null = null;
export const takeMark = (): Mark | null => {
  const m = next;
  next = null;
  return m;
};
/** A session on the first passage; the rest follow it one by one. */
export function markOf(k: Start, L: Segs, src = ''): Mark {
  const { st, prefs } = useHifz.getState();
  const [a, b] = L[0];
  return newMark(k, a, b, { src, q: L.slice(1), rp: prefs.reps[repKind(st, k, a, b, src)] });
}
export function openSession(m: Mark, replace = false): void {
  next = m;
  markQuran(QU.START);
  (replace ? swapTo : to)('session');
}
export const begin = (k: Start, L: Segs, src = '', replace = false): void => openSession(markOf(k, L, src), replace);
/** The mark for a part of today's portion: where it was left, or its beginning. */
export function itemMark(x: PlanItem, from?: Seg): Mark {
  const { resume, docs } = useHifz.getState();
  return !from && resume?.src === x.key ? resume : markOf(itemStart(x, docs), from ? [from] : x.segs, x.key);
}

// ── Choosing a passage for something else ──
export type PickRequest = { k: PickFor; cur?: Seg; onPick?: (L: Segs) => void };
let asked: PickRequest = { k: 'review' };
export function askPick(r: PickRequest): void {
  asked = r;
  to('pick');
}
export const pickRequest = (): PickRequest => asked;
