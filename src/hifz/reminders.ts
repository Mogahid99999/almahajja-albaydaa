/**
 * Local reminders, all on until the student turns them off. One a day at the hour
 * they chose, saying what that day holds of the kinds they want. If the wird is left,
 * an evening nudge the same day, a word the next morning, and one after three and
 * seven days away. Ten days ahead, worked out again after every change (the ones
 * for a wird that was then done are simply not planned again). With the twenty
 * lesson reminders they stay at about forty, well under the 64 iOS allows.
 */
import { cancelLocalByPrefix, scheduleLocalAt } from '@/lib/notifications';

import { goalNow, goalMax } from './engine/metrics';
import { project, type PlanKind } from './engine/plan';
import { eventsOn } from './model/day';
import { goalSentence } from './model/goals';
import { nFaces, passages } from './model/words';
import { goalsOf, useHifz, type HifzStore, type Prefs } from './store';

export const HIFZ_REMINDER_PREFIX = 'hifz:';
export const HIFZ_REMINDER_DAYS = 10;
export type Planned = { id: string; atMs: number; title: string; body: string };

const OF: Record<PlanKind, keyof Prefs['rem']> = { new: 'near', near: 'near', far: 'far', cyc: 'cyc', date: 'cyc' };
const NAME: Record<PlanKind, string> = { new: 'الجديد', near: 'القريب', far: 'البعيد', cyc: 'دورتك', date: 'موعدك' };
export const anyReminder = (p: Prefs): boolean => Object.values(p.rem).some(Boolean);

export function planReminders(s: Pick<HifzStore, 'st' | 'docs' | 'events' | 'prefs' | 'day' | 'plan'>, nowMs: number): Planned[] {
  const { prefs, day } = s;
  if (!anyReminder(prefs)) return [];
  const [h, m] = prefs.remT.split(':').map(Number);
  const goals = prefs.rem.goal ? goalsOf(s.docs).filter((g) => g.on && goalNow(s.events, s.st, g, day) < goalMax(g) && (g.per !== 'date' || g.end >= day)) : [];
  const days = prefs.rem.near || prefs.rem.far || prefs.rem.cyc || prefs.rem.lapse ? project(s.st, day, HIFZ_REMINDER_DAYS) : [];
  const done = eventsOn(s.events, day).length > 0;
  const out: Planned[] = [];
  const when = (i: number, hh: number, mm: number): number => {
    const t = new Date(nowMs);
    t.setHours(0, 0, 0, 0);
    t.setDate(t.getDate() + i);
    t.setHours(hh, mm);
    return t.getTime();
  };
  const future = (ms: number): boolean => ms > nowMs + 30_000;
  const minutes = h * 60 + m;
  // The evening nudge: two hours after the chosen time, never later than 22:30, and only when that leaves room.
  const lateMin = Math.min(minutes + 120, 22 * 60 + 30);
  const dueAll = (i: number) => (i === 0 ? s.plan.items : (days[i]?.items ?? []));
  for (let i = 0; i < HIFZ_REMINDER_DAYS; i++) {
    const at = when(i, h, m);
    const items = dueAll(i).filter((x) => prefs.rem[OF[x.k]]);
    if (future(at)) {
      const parts = items.slice(0, 3).map((x) => `${NAME[x.k]}: ${x.segs.length === 1 ? passages(x.segs) : nFaces(x.w)}`);
      // A goal is only worth a word on a day nothing was done yet.
      const goal = goals.find((g) => g.per !== 'date' || g.end >= day + i);
      if (goal && !(i === 0 && done)) parts.push(`هدفك: ${goalSentence(goal)}`);
      if (parts.length) out.push({ id: `${HIFZ_REMINDER_PREFIX}${day + i}`, atMs: at, title: items.length ? 'ورد الحفظ' : 'حفظ القرآن', body: parts.join(' · ') });
    }
    // Left undone: the same evening. Taken back by the next plan the moment the wird is done.
    const late = when(i, Math.floor(lateMin / 60), lateMin % 60);
    if (prefs.rem.lapse && lateMin - minutes >= 45 && dueAll(i).length && future(late)) {
      out.push({ id: `${HIFZ_REMINDER_PREFIX}late:${day + i}`, atMs: late, title: 'ورد اليوم لم يكتمل', body: 'قليلٌ دائم خيرٌ من كثير منقطع. بضع دقائق تحفظ لك المداومة.' });
    }
  }
  if (prefs.rem.lapse) {
    const work = s.plan.items.length > 0 || days.some((d, i) => i > 0 && d.items.length > 0);
    // The morning after a wird that was left, and then the long absences. Each new plan moves them on.
    if (work && !done && s.plan.items.length > 0 && future(when(1, 9, 0))) {
      out.push({ id: `${HIFZ_REMINDER_PREFIX}back:${day + 1}`, atMs: when(1, 9, 0), title: 'فاتك ورد أمس', body: 'ابدأ اليوم بما تيسّر منه، ولا تتركه يتراكم.' });
    }
    if (work) {
      for (const n of [3, 7]) {
        out.push({ id: `${HIFZ_REMINDER_PREFIX}away:${n}`, atMs: when(n, 10, 0), title: 'اشتقنا لوردك', body: `مضت ${n === 3 ? 'ثلاثة' : 'سبعة'} أيام دون ورد. ابدأ بالقليل، فالرجوع أيسر مما تظن.` });
      }
    }
  }
  return out;
}

let running: Promise<void> = Promise.resolve();
const replace = (plan: () => Planned[]): Promise<void> => {
  const job = async () => {
    await cancelLocalByPrefix(HIFZ_REMINDER_PREFIX);
    for (const r of plan()) await scheduleLocalAt(r.id, r.atMs, { title: r.title, body: r.body, data: { route: '/(student)/hifz' } });
  };
  running = running.then(job, job).catch(() => undefined);
  return running;
};
export const clearReminders = (): Promise<void> => replace(() => []);

/** Keep them up to date while the module is open. Answers how to stop. */
export function watchReminders(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let was = '';
  const look = () => {
    timer = null;
    const s = useHifz.getState();
    if (s.status !== 'ready') return;
    const plan = planReminders(s, Date.now());
    const now = JSON.stringify(plan);
    if (now === was) return;
    was = now;
    void replace(() => plan);
  };
  const soon = () => {
    timer ??= setTimeout(look, 1500);
  };
  soon();
  const stop = useHifz.subscribe((a, b) => {
    if (a.st !== b.st || a.docs !== b.docs || a.plan !== b.plan || a.status !== b.status) soon();
  });
  return () => {
    stop();
    if (timer) clearTimeout(timer);
  };
}
