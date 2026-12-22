/**
 * Today: the portion, how much of it is done, and what was worked on. The
 * portion as it was shown is kept for the day (table `days`), so progress is
 * measured against it whatever is finished or changed later.
 */
import type { DayRow } from '../db/store';
import type { HifzEvent } from '../engine/events';
import { cycleLeft, dayPlan, keptOf, type DayPlan, type HifzState } from '../engine/plan';
import { both, faces, norm, union, type Segs } from '../engine/segs';

export type Today = DayRow & {
  /** «خذ الورد التالي الآن»: cycle → how many portions were left when it was asked for. */
  more?: Record<string, number>;
};
export const EMPTY_TODAY: Today = { items: [], skip: [] };

export function planToday(st: HifzState, day: number, row: Today): DayPlan {
  const more = row.more ?? {};
  if (!Object.keys(more).length) return dayPlan(st, day, row.skip);
  const K = keptOf(st);
  const cycles = st.cycles.map((c) => (c.hit === day && more[c.id] === cycleLeft(c, K) ? { ...c, hit: 0 } : c));
  return dayPlan({ ...st, cycles }, day, row.skip);
}

/** The row with what is asked for now added to what was shown before; the same object when nothing is new. */
export function withShown(row: Today, plan: DayPlan): Today {
  let changed = false;
  const items = row.items.map((i) => ({ ...i }));
  for (const x of plan.items) {
    const was = items.find((i) => i.key === x.key);
    if (!was) {
      items.push({ key: x.key, segs: x.segs, w: x.w });
      changed = true;
      continue;
    }
    const segs = union(was.segs, x.segs);
    const w = faces(segs);
    if (w > was.w + 1e-6) {
      was.segs = segs;
      was.w = w;
      changed = true;
    }
  }
  return changed ? { ...row, items } : row;
}

export const eventsOn = (events: readonly HifzEvent[], day: number): HifzEvent[] =>
  events.filter((e) => e.day === day && !e.deleted && e.kind !== 'prior' && e.kind !== 'remove').sort((a, b) => (a.id < b.id ? -1 : 1));
export const workedOn = (e: HifzEvent): Segs => norm([...(e.nw ?? []), ...(e.ks ?? []), ...(e.pr ?? [])]);

/** Pages of today's portion: done, the whole, and the share done (0–1). */
export function progress(today: readonly HifzEvent[], row: Today, plan: DayPlan): { done: number; all: number; share: number } {
  const gone = norm(today.flatMap((e) => [...(e.nw ?? []), ...(e.ks ?? [])]));
  // One by one, as a cycle allowed to repeat may ask for the same pages twice.
  const done = row.items.reduce((t, i) => {
    const left = plan.items.find((x) => x.key === i.key)?.segs ?? [];
    const did = faces(both(i.segs, gone)) - faces(both(left, gone));
    return t + Math.max(0, did);
  }, 0);
  const all = done + plan.w;
  return { done, all, share: all ? done / all : 0 };
}
