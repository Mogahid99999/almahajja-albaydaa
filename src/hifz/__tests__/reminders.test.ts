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

const OFF = { near: false, far: false, cyc: false, goal: false, lapse: false };
const daily = <T extends { id: string }>(L: T[]) => L.filter((x) => /^hifz:\d+$/.test(x.id));

test('on from the start, and silent once every kind is turned off', () => {
  expect(planReminders(s(), at(9)).length).toBeGreaterThan(5);
  setPrefs({ rem: OFF });
  expect(planReminders(s(), at(9))).toEqual([]);
});

test('a choice saved before the evening nudge existed gets it on, and a kept «off» stays off', async () => {
  await act(setDoc('prefs', 'main', { rem: { near: false, far: true, cyc: true, goal: true } }));
  expect(s().prefs.rem).toEqual({ near: false, far: true, cyc: true, goal: true, lapse: true });
});

test('everything on: one a day at the chosen hour, and under 64 with the lessons', async () => {
  setPrefs({ rem: { ...OFF, near: true, far: true, cyc: true, goal: true }, remT: '20:00' });
  await act(setDoc('goal', newId(), newGoal(s().day)));
  const L = planReminders(s(), at(9));
  const D = daily(L);
  expect(D.length).toBeGreaterThan(5);
  expect(D.length).toBeLessThanOrEqual(HIFZ_REMINDER_DAYS);
  expect(L).toEqual(D); // lapse is off here: nothing else
  expect(L.length + REMINDER_MAX).toBeLessThan(64);
  expect(new Set(L.map((x) => x.id)).size).toBe(L.length);
  expect(D.every((x) => new Date(x.atMs).getHours() === 20 && x.atMs > at(9) && L.find((y) => y.id === x.id)?.body)).toBe(true);
  // After that hour, today's is gone.
  expect(daily(planReminders(s(), at(21))).length).toBeLessThan(HIFZ_REMINDER_DAYS);
});

test('a wird left: the same evening, the morning after, and after three and seven days away, still under 64', () => {
  setPrefs({ rem: { ...OFF, lapse: true }, remT: '20:00' });
  const L = planReminders(s(), at(9));
  const hour = (id: string) => new Date(L.find((x) => x.id === id)!.atMs).getHours();
  const today = s().day;
  expect(hour(`hifz:late:${today}`)).toBe(22);
  expect(hour(`hifz:back:${today + 1}`)).toBe(9);
  expect(hour('hifz:away:3')).toBe(10);
  expect(hour('hifz:away:7')).toBe(10);
  expect(L.every((x) => x.atMs > at(9) && x.title && x.body)).toBe(true);
  expect(new Set(L.map((x) => x.id)).size).toBe(L.length);
  expect(L.length + REMINDER_MAX).toBeLessThan(64);
  // Nothing of the daily reminder when only this is on.
  expect(daily(L)).toEqual([]);
  // After the evening nudge's hour it is gone for today, and the morning one stays.
  const late = planReminders(s(), at(23));
  expect(late.some((x) => x.id === `hifz:late:${today}`)).toBe(false);
  expect(late.some((x) => x.id === `hifz:back:${today + 1}`)).toBe(true);
});

test('no evening nudge when the chosen hour leaves no room for it, and none when turned off', () => {
  setPrefs({ rem: { ...OFF, lapse: true }, remT: '22:00' });
  expect(planReminders(s(), at(9)).some((x) => x.id.startsWith('hifz:late:'))).toBe(false);
  setPrefs({ rem: { ...OFF, near: true, far: true, cyc: true, goal: true } });
  expect(planReminders(s(), at(9)).every((x) => /^hifz:\d+$/.test(x.id))).toBe(true);
});

test('they follow every change, replace what was there, and touch nothing of the lessons', async () => {
  mockPending.set('sched:1', 1);
  const stop = watchReminders();
  setPrefs({ rem: { ...OFF, near: true, far: true }, remT: '20:00' });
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
