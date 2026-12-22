/** @jest-environment node */
/** Plans over the real store: a cycle edited half-way keeps what was done, and changes nothing memorized. */
jest.mock('../db/open', () => ({ openHifzDb: async () => jest.requireActual('../testing/nodeDb').nodeDb() }));
jest.mock('@/lib/notifications', () => ({}));

/* eslint-disable import/first */
import { newId, type CycleDoc } from '../engine/events';
import { cyclePool, keptOf } from '../engine/plan';
import { juzOf, suraStart } from '../engine/quran';
import { both, minus, size, some, union, type Segs } from '../engine/segs';
import { cycleCount, cycleRows, docOf, draftShares, editDraft, move, newDraft, pause, restart, resume } from '../model/cycles';
import { pageKinds, pageLevels } from '../model/map';
import { farOf, nearOf, places, scopePool } from '../model/random';
import { act, closeHifz, openHifz, setDoc, useHifz } from '../store';
/* eslint-enable import/first */

const s = () => useHifz.getState();
const cycle = () => s().st.cycles[0];
const doc = () => s().docs.get('cycle:c1')!.body as CycleDoc;
const review = (L: Segs) => act({ events: [{ id: newId(), day: s().day, kind: 'review', ks: L, src: 'c:c1', edited_at: 0 }] });
beforeEach(async () => {
  closeHifz();
  await openHifz('u1');
  await act({ events: [{ id: newId(), day: s().day - 60, kind: 'prior', nw: [[suraStart(57), 6235]], self: 2, edited_at: 0 }] });
});
const save = async (edit: Partial<ReturnType<typeof newDraft>>) => act(setDoc('cycle', 'c1', docOf(s().st, { ...newDraft(s().st, s().day, false), ...edit })));

test('a cycle of six days: the portions make up all of it, once', async () => {
  await save({ days: 6 });
  const all = cycle().shares;
  expect(all).toHaveLength(6);
  expect(all.reduce((n, x) => n + size(x), 0)).toBe(size(keptOf(s().st)));
  expect(cycleCount(s().st, cycle())).toEqual([0, 6]);
  expect(cycleRows(s().st, cycle(), s().day).map((r) => r.d)).toEqual([0, 1, 2, 3, 4, 5].map((i) => s().day + i));
});
test('edited half-way: what was done stays done, what is left is shared out again, the memorized is untouched', async () => {
  await save({ days: 6 });
  await review(cycle().shares[0]);
  await review(cycle().shares[1]);
  expect(cycleCount(s().st, cycle())[0]).toBe(2);
  const kept = JSON.stringify(s().st.ranges);
  const done = union(cycle().shares[0], cycle().shares[1]);
  const d = { ...editDraft(s().st, cycle(), doc(), s().day), days: 2 };
  expect(draftShares(s().st, d)).toHaveLength(2);
  expect(some(both(draftShares(s().st, d).flat(), done))).toBe(false);
  await act(setDoc('cycle', 'c1', docOf(s().st, d)));
  expect(cycleCount(s().st, cycle())).toEqual([2, 4]);
  expect(JSON.stringify(s().st.ranges)).toBe(kept);
  // Saved again with nothing changed: the same.
  await act(setDoc('cycle', 'c1', docOf(s().st, editDraft(s().st, cycle(), doc(), s().day))));
  expect(cycleCount(s().st, cycle())).toEqual([2, 4]);
  // From the beginning: all of it.
  await act(setDoc('cycle', 'c1', restart(s().st, doc(), 0, s().day)));
  expect(cycleCount(s().st, cycle())[0]).toBe(0);
  expect(size(cyclePool(cycle(), keptOf(s().st)))).toBe(size(keptOf(s().st)));
});
test('paused it asks for nothing; resumed it goes on from where it was', async () => {
  await save({ days: 6 });
  await review(cycle().shares[0]);
  await act(setDoc('cycle', 'c1', pause(doc())));
  expect(cycle().on).toBe(false);
  await act(setDoc('cycle', 'c1', resume(doc())));
  expect(cycle().on).toBe(true);
  expect(cycleCount(s().st, cycle())).toEqual([1, 6]);
});
test('moving a page from one portion to the next loses none and repeats none', () => {
  const d = { ...newDraft(s().st, s().day, false), days: 5 };
  const was = draftShares(s().st, d);
  const now = draftShares(s().st, move(s().st, d, 1, 1));
  expect(now).not.toEqual(was);
  expect(now.reduce((n, x) => n + size(x), 0)).toBe(was.reduce((n, x) => n + size(x), 0));
  expect(some(minus(was.flat(), now.flat()))).toBe(false);
});
test('the map: every page has its colour, and only what is memorized is strong', () => {
  const L = pageLevels(s().st);
  expect([L.length, L[0], L[603] > 0]).toEqual([604, 0, true]);
  const K = pageKinds(s().st);
  expect([K.length, K[0], K[603] > 0]).toEqual([604, 0, true]);
});
test('random places: inside what was asked for, with ayat to go on with, one to a page', () => {
  const { st } = s();
  expect(size(nearOf(st)) + size(farOf(st))).toBe(size(keptOf(st)));
  const P = places(st, scopePool(st, 'juz', 30, []), false, 3);
  expect(P.length).toBeGreaterThan(15);
  expect(P.every((x) => juzOf(x.g) === 29 && x.n > 0)).toBe(true);
  expect(places(st, [[0, 6]], false, 3)).toEqual([]); // not memorized: nothing to go on with
});
