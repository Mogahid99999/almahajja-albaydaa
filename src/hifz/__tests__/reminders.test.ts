/** @jest-environment node */
/** Local reminders: one a day at most, and room left for the lessons' own under the 64 iOS keeps. */
jest.mock('../db/open', () => ({ openHifzDb: async () => jest.requireActual('../testing/nodeDb').nodeDb() }));
const mockPending = new Map<string, number>();
jest.mock('@/lib/notifications', () => ({
  cancelLocalByPrefix: async (p: string) => void [...mockPending.keys()].filter((k) => k.startsWith(p)).forEach((k) => mockPending.delete(k)),
  scheduleLocalAt: async (id: string, at: number) => void mockPending.set(id, at),
}));

/* eslint-disable import/first */
import { REMINDER_MAX } from '@/lib/scheduleReminders';

import { newId } from '../engine/events';
import { suraStart } from '../engine/quran';
import { newGoal } from '../model/goals';
import { template } from '../model/wird';
import { clearReminders, HIFZ_REMINDER_DAYS, planReminders, watchReminders } from '../reminders';
import { act, closeHifz, openHifz, setDoc, setPrefs, useHifz } from '../store';
/* eslint-enable import/first */

const s = () => useHifz.getState();
const at = (h: number) => new Date(2026, 11, 17, h).getTime();
const flush = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: at(9) });
  mockPending.clear();
  closeHifz();
  await openHifz('u1');
  await act({ events: [{ id: newId(), day: s().day - 60, kind: 'prior', nw: [[suraStart(57), 6235]], self: 2, edited_at: 0 }] });
  await act(setDoc('wird', 'main', template(s().st, s().st.rv, 'both', 'mid')));
});
afterEach(() => jest.useRealTimers());

test('off until asked for', () => expect(planReminders(s(), at(9))).toEqual([]));

test('everything on: one a day at the chosen hour, and under 64 with the lessons', async () => {
  setPrefs({ rem: { near: true, far: true, cyc: true, goal: true }, remT: '20:00' });
  await act(setDoc('goal', newId(), newGoal(s().day)));
  const L = planReminders(s(), at(9));
  expect(L.length).toBeGreaterThan(5);
  expect(L.length).toBeLessThanOrEqual(HIFZ_REMINDER_DAYS);
  expect(L.length + REMINDER_MAX).toBeLessThan(64);
  expect(new Set(L.map((x) => x.id)).size).toBe(L.length);
  expect(L.every((x) => new Date(x.atMs).getHours() === 20 && x.atMs > at(9) && x.body)).toBe(true);
  // After that hour, today's is gone.
  expect(planReminders(s(), at(21)).length).toBeLessThan(HIFZ_REMINDER_DAYS);
});

test('they follow every change, replace what was there, and touch nothing of the lessons', async () => {
  mockPending.set('sched:1', 1);
  const stop = watchReminders();
  setPrefs({ rem: { near: true, far: true, cyc: false, goal: false }, remT: '20:00' });
  await flush();
  jest.advanceTimersByTime(1600);
  await flush();
  const first = [...mockPending.values()];
  expect(first.length).toBeGreaterThan(5);
  setPrefs({ remT: '08:00' });
  await flush();
  jest.advanceTimersByTime(1600);
  await flush();
  const mine = [...mockPending].filter(([k]) => k.startsWith('hifz:'));
  expect(mine.every(([, t]) => new Date(t).getHours() === 8)).toBe(true);
  expect(mine.length).toBeLessThanOrEqual(HIFZ_REMINDER_DAYS);
  stop();
  await clearReminders();
  expect([...mockPending.keys()]).toEqual(['sched:1']);
});
