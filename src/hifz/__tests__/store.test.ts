/** @jest-environment node */
/** The module's state over a real SQLite: what one student does in a day, and what survives closing the app. */
import type { DatabaseSync } from 'node:sqlite';

import { suraStart } from '../engine/quran';
import { some } from '../engine/segs';
import { progress, eventsOn } from '../model/day';
import { newMark, newOutcome, outcomeChange, undoChange } from '../model/session';
import { guessMode, template } from '../model/wird';
import { nodeDb } from '../testing/nodeDb';

let mockFiles: Record<string, DatabaseSync>;
jest.mock('../db/open', () => ({
  openHifzDb: (uid: string) => jest.requireActual('../testing/nodeDb').nodeDb((mockFiles[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:'))),
}));

// eslint-disable-next-line import/first
import { act, changeToday, closeHifz, endSession, keepPlace, openHifz, refreshDay, setDoc, setPrefs, useHifz, wirdOf } from '../store';

void nodeDb;
const s = () => useHifz.getState();
const NABA = suraStart(77);
const reopen = async () => {
  closeHifz();
  await openHifz('u1');
};
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 17, 9) });
  mockFiles = {};
  closeHifz();
  await openHifz('u1');
});
afterEach(() => jest.useRealTimers());

async function memorize(a: number, b: number, over: Partial<ReturnType<typeof newOutcome>> = {}) {
  const { st, day, docs } = s();
  const o = { ...newOutcome(newMark('new', a, b), 60), ...over };
  const c = outcomeChange(st, o, day, wirdOf(docs));
  await act(c);
  return { c, o, before: st, wird: wirdOf(docs) };
}

test('a new student: the session is recorded once, whatever is chosen after it', async () => {
  const { o, before } = await memorize(NABA, NABA + 4);
  expect(s().st.ranges).toMatchObject([{ a: NABA, b: NABA + 4, st: 'kept', str: 0.4 }]);
  await act(outcomeChange(before, { ...o, self: 3, note: 'ملاحظة' }, s().day, null));
  expect(s().events).toHaveLength(1);
  expect(s().st.ranges[0].str).toBe(0.6);
  // «ما زلت أحفظه», then back
  await act(outcomeChange(before, { ...o, status: 'learn' }, s().day, null));
  expect(s().st.ranges).toMatchObject([{ st: 'learn' }]);
  const c = outcomeChange(before, o, s().day, null);
  await act(c);
  expect(s().st.ranges).toMatchObject([{ st: 'kept' }]);
  await act(undoChange(c, null));
  expect(s().st.ranges).toEqual([]);
});

test('everything is still there after the app was closed', async () => {
  await memorize(NABA, NABA + 4);
  setPrefs({ size: 3 });
  setPrefs({ view: 'flow' });
  await act(setDoc('note', String(NABA), { t: '', n: 'هنا', d: 1 }));
  await reopen();
  expect(s().st.ranges).toHaveLength(1);
  expect(s().prefs).toMatchObject({ size: 3, view: 'flow' });
  expect(s().docs.get(`note:${NABA}`)?.body).toMatchObject({ n: 'هنا' });
});

test('a session cut off by closing the app is offered to go on with; a finished one is not', async () => {
  keepPlace(newMark('review', NABA, NABA + 9, { p: 583, rn: 3 }));
  jest.advanceTimersByTime(300);
  await reopen();
  expect(s().resume).toMatchObject({ a: NABA, p: 583, rn: 3 });
  // Another session begun and finished leaves the first where it was.
  keepPlace(newMark('new', 0, 6));
  endSession();
  await reopen();
  expect(s().resume).toMatchObject({ a: NABA });
  endSession(null);
  await reopen();
  expect(s().resume).toBeNull();
});

test('done and left always make up the portion of the day, and a new day begins again', async () => {
  await act({ events: [{ id: '0', day: s().day - 30, kind: 'prior', nw: [[suraStart(77), 6235]], edited_at: 0 }] });
  const rv = template(s().st, s().st.rv, guessMode(s().st, true), 'mid');
  await act(setDoc('wird', 'main', { ...rv, posFrom: '1' }));
  const whole = s().plan.w;
  expect(s().plan.items.map((x) => x.k)).toEqual(['new', 'near', 'far']);
  const now = () => progress(eventsOn(s().events, s().day), s().today, s().plan);
  expect(now()).toMatchObject({ done: 0, share: 0 });
  const [x] = s().plan.items[0].segs;
  await memorize(x[0], x[1], { src: 'new' });
  expect(now().all).toBeCloseTo(whole, 5);
  const near = s().plan.items.find((i) => i.k === 'near')!;
  for (const [a, b] of near.segs) await act(outcomeChange(s().st, { ...newOutcome(newMark('review', a, b, { src: 'near' }), 60) }, s().day, null));
  expect(s().plan.items.map((i) => i.k)).toEqual(['far']);
  expect(now().all).toBeCloseTo(whole, 1);
  changeToday((t) => ({ ...t, skip: ['far'] }));
  expect(s().plan.items).toEqual([]);
  await reopen();
  expect(s().plan.items).toEqual([]);
  jest.setSystemTime(new Date(2026, 11, 18, 0, 5));
  await refreshDay();
  expect(s().today.skip).toEqual([]);
  expect(some(s().plan.items[0].segs)).toBe(true);
  expect(now().done).toBe(0);
});

test('memorizing elsewhere asks where to go on from, and the answer can be changed', async () => {
  await memorize(NABA, NABA + 4);
  const far = suraStart(17);
  const { st, day, docs } = s();
  const o = newOutcome(newMark('new', far, far + 9), 60);
  await act(outcomeChange(st, o, day, wirdOf(docs)));
  expect(s().st.rv.pos).toBe(NABA + 4);
  await act(outcomeChange(st, { ...o, move: true }, day, wirdOf(docs)));
  expect(s().st.rv.pos).toBe(far + 9);
  await act(outcomeChange(st, { ...o, move: true, status: 'learn' }, day, wirdOf(docs)));
  expect(s().st.rv.pos).toBe(NABA + 4);
});

test('another account sees nothing of this one', async () => {
  await memorize(NABA, NABA + 4);
  mockFiles = {};
  await openHifz('u2');
  expect(s()).toMatchObject({ uid: 'u2', events: [], resume: null });
});

test('what was done before the phone had an account joins it, once, and changes nothing it already had', async () => {
  closeHifz();
  await openHifz('local');
  await memorize(NABA, NABA + 4);
  setPrefs({ size: 3 });
  await act({});
  await openHifz('u2');
  expect(s().st.ranges).toMatchObject([{ a: NABA, b: NABA + 4, st: 'kept' }]);
  expect(s().prefs.size).toBe(3);
  await openHifz('u3'); // another account on the same phone
  expect(s().events).toHaveLength(0);
  // An account that has its own settings keeps them.
  setPrefs({ size: 0 });
  await act({});
  await openHifz('local');
  setPrefs({ size: 2 });
  await memorize(NABA + 5, NABA + 6);
  await openHifz('u3');
  expect(s().prefs.size).toBe(0);
  expect(s().events).toHaveLength(1);
});
