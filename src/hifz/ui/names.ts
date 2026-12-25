/** How each part of the day's portion looks and what it is called. */
import type { CycleDoc } from '../engine/events';
import type { PlanItem, PlanKind, Wird } from '../engine/plan';
import type { Doc } from '../db/store';
import type { Start } from '../model/picker';
import type { Icon } from './kit';

export const KIND: Record<PlanKind, { icon: Icon; bg: string; ink: string }> = {
  new: { icon: 'book-open', bg: '#c9a463', ink: '#16241f' },
  near: { icon: 'rotate-ccw', bg: '#5b9a87', ink: '#0c1c18' },
  far: { icon: 'layers', bg: '#1f4a42', ink: '#f6f0e2' },
  cyc: { icon: 'repeat', bg: '#7b5b80', ink: '#ffffff' },
  date: { icon: 'calendar', bg: '#a4603d', ink: '#ffffff' },
};
export const START: Record<Start, { t: string; icon: Icon; ask: string; go: string }> = {
  new: { t: 'حفظ', icon: 'book-open', ask: 'ماذا تحفظ؟', go: 'ابدأ الحفظ' },
  review: { t: 'مراجعة', icon: 'rotate-ccw', ask: 'ماذا تراجع؟', go: 'ابدأ المراجعة' },
  test: { t: 'تسميع', icon: 'mic', ask: 'ماذا تسمّع؟', go: 'ابدأ التسميع' },
};
/** What «تسميع» is called where the app itself listens. */
export const SMART_TEST = 'تسميع ذكي';
export const cycleDoc = (docs: Map<string, Doc>, key: string): CycleDoc | null =>
  (docs.get(`cycle:${key.replace(/^c:/, '')}`)?.body as CycleDoc | null | undefined) ?? null;
export function itemName(x: Pick<PlanItem, 'k' | 'key'>, docs: Map<string, Doc>, rv: Wird): string {
  if (x.k === 'cyc') return cycleDoc(docs, x.key)?.name ?? 'دورة مراجعة';
  if (x.k === 'new') return 'احفظ الجديد';
  if (x.k === 'near') return 'راجع القريب';
  if (x.k === 'date') return 'راجع موعدك';
  return rv.near.on ? 'راجع البعيد' : 'راجع محفوظك';
}
export const itemIcon = (x: Pick<PlanItem, 'k' | 'key'>, docs: Map<string, Doc>): Icon =>
  x.k === 'cyc' && cycleDoc(docs, x.key)?.sard ? 'mic' : KIND[x.k].icon;
export const itemStart = (x: Pick<PlanItem, 'k' | 'key'>, docs: Map<string, Doc>): Start =>
  x.k === 'new' ? 'new' : x.k === 'cyc' && cycleDoc(docs, x.key)?.how === 'test' ? 'test' : 'review';
/** Where a session was started from, under its title. */
export const sourceName = (src: string, docs: Map<string, Doc>): string =>
  src.startsWith('c:') ? (cycleDoc(docs, src)?.name ?? '') : src ? 'من ورد اليوم' : '';
