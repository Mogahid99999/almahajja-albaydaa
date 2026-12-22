/** @jest-environment node */
/** When the phone sends, when it does not, and whose data it is. The rules of the server itself: tests/contract/hifz-sync. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DatabaseSync } from 'node:sqlite';

import type { Batch, Reply } from '../../db/sync';

let mockFiles: Record<string, DatabaseSync>;
jest.mock('../../db/open', () => ({
  openHifzDb: (uid: string) => jest.requireActual('../../testing/nodeDb').nodeDb((mockFiles[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:'))),
  deleteHifzDb: async (uid: string) => void delete mockFiles[uid],
}));
let mockReconnect: () => void = () => {};
jest.mock('@/lib/connectivity', () => ({ onReconnect: (f: () => void) => ((mockReconnect = f), () => {}) }));
const mockSync = jest.fn();
jest.mock('@/api/hifz', () => ({ HifzRefused: class extends Error {}, hifzSync: (...a: unknown[]) => mockSync(...a) }));

/* eslint-disable import/first */
import { HifzRefused } from '@/api/hifz';
import { hifzRevSeen } from '@/stores/hifzFlagsStore';
import { newId } from '../../engine/events';
import { act, closeHifz, noteOf, openHifz, readOldNotes, restoreNote, setDoc, useHifz } from '../../store';
import { answerOffer, forgetAccount, forgetGuest, lastCall, noteAccount, stopSync, TIMEOUT_MS, useHifzSync } from '..';

/** A server that takes everything, one student at a time. */
let rev = 0;
const takes = async (_uid: string, b: Batch): Promise<Reply> => ({
  now: b.now, more: false, reset: false, no: [], events: [], docs: [],
  ok: [...b.events.map((e) => [e.id, e.at, ++rev] as [string, number, number]), ...b.docs.map((d) => [`${d.kind}:${d.key}`, d.at, ++rev] as [string, number, number])],
  rev,
});
const says = (over: Partial<Reply>) => async (u: string, b: Batch) => ({ ...(await takes(u, b)), ...over });
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
const z = () => useHifzSync.getState();
const review = () => act({ events: [{ id: newId(), day: useHifz.getState().day, kind: 'review', ks: [[0, 6]], edited_at: 0 }] });
const write = (g: number, n: string) => act(setDoc('note', String(g), { t: '', n, d: 1 }));
const note = (g: number) => noteOf(useHifz.getState().docs, g)?.n;
async function enter(uid: string, guest = false) {
  await openHifz(uid);
  await noteAccount(uid, guest);
  await pass(1);
}
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 17, 9) });
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  mockFiles = {};
  rev = 0;
  stopSync();
  closeHifz();
  await AsyncStorage.clear();
  mockSync.mockReset().mockImplementation(takes);
});
afterEach(() => jest.useRealTimers());

test('a guest is never sent; the same person with an account is, with all they did before', async () => {
  await enter('u1', true);
  await review();
  await write(255, 'أولى');
  mockReconnect();
  await pass(3600_000);
  expect(mockSync).not.toHaveBeenCalled();
  expect(z().state).toBe('off');
  await noteAccount('u1', false); // registering keeps the id
  await pass(1);
  expect(mockSync.mock.calls[0][1]).toMatchObject({ rev: 0, events: [{ body: { kind: 'review' } }], docs: [{ kind: 'note' }] });
  expect(z()).toMatchObject({ state: 'idle', pending: 0, offer: null });
});

test('once when the account is new here, then only when there is something: no clock runs', async () => {
  await enter('u1');
  expect(mockSync).toHaveBeenCalledTimes(1);
  await pass(6 * 3600_000);
  mockReconnect();
  await pass(1);
  expect(mockSync).toHaveBeenCalledTimes(1);
  // Three changes close together go out as one.
  await review();
  await write(1, 'أ');
  await write(2, 'ب');
  await pass(1);
  expect(z().pending).toBe(3);
  await pass(2_000);
  expect(mockSync).toHaveBeenCalledTimes(2);
  expect(z().pending).toBe(0);
  // Another phone was ahead, or not.
  hifzRevSeen(z().rev!);
  await pass(1);
  expect(mockSync).toHaveBeenCalledTimes(2);
  hifzRevSeen(z().rev! + 1);
  await pass(1);
  expect(mockSync).toHaveBeenCalledTimes(3);
});

test('no connection: tried again after 1, 5, then every 15 minutes, and at once when it is back', async () => {
  await enter('u1');
  mockSync.mockReset().mockRejectedValue(new TypeError('Network request failed'));
  await review();
  await pass(2_000);
  expect([mockSync.mock.calls.length, z().state, z().pending]).toEqual([1, 'failed', 1]);
  for (const [min, n] of [[1, 2], [5, 3], [15, 4], [15, 5]]) {
    await pass(min * 60_000 - 10);
    expect(mockSync).toHaveBeenCalledTimes(n - 1);
    await pass(10);
    expect(mockSync).toHaveBeenCalledTimes(n);
  }
  mockSync.mockImplementation(takes);
  mockReconnect();
  await pass(1);
  expect(z()).toMatchObject({ state: 'idle', pending: 0 });
});

test('a request that never ends is let go after 20 seconds, and sent again', async () => {
  await enter('u1');
  mockSync.mockImplementationOnce(() => new Promise(() => {}));
  await review();
  await pass(2_000);
  expect(z().state).toBe('busy');
  await pass(TIMEOUT_MS);
  expect(z()).toMatchObject({ state: 'failed', pending: 1 });
  await pass(60_000);
  expect(z()).toMatchObject({ state: 'idle', pending: 0 });
});

test('refused by the rules is not asked again every minute', async () => {
  await enter('u1');
  mockSync.mockReset().mockRejectedValue(new HifzRefused('off'));
  await review();
  await pass(3600_000);
  expect(mockSync).toHaveBeenCalledTimes(1);
  expect(z().pending).toBe(1);
});

test('what is changed while it is being sent is sent again, not lost', async () => {
  await enter('u1');
  let answer = () => {};
  mockSync.mockImplementationOnce((u: string, b: Batch) => new Promise((r) => (answer = () => void takes(u, b).then(r))));
  await write(5, 'أولى');
  await pass(2_000);
  await write(5, 'ثانية');
  answer();
  await pass(1);
  expect(mockSync.mock.calls.at(-1)![1].docs).toMatchObject([{ key: '5', base: 1, body: { n: 'ثانية' } }]);
  expect([note(5), z().pending]).toEqual(['ثانية', 0]);
});

test('what comes from another phone is shown at once; mine it replaced can be brought back', async () => {
  await enter('u1');
  await write(255, 'كتبتها هنا');
  await pass(2_000);
  const at = Date.now() + 5;
  mockSync.mockImplementationOnce(says({
    rev: 9,
    events: [{ id: newId(), day: useHifz.getState().day, at, deleted: false, body: { kind: 'prior', nw: [[0, 6]] } }],
    docs: [{ kind: 'note', key: '255', at, rev: 9, body: { t: '', n: 'كتبتها هناك', d: 1 } }],
  }));
  hifzRevSeen(9);
  await pass(1);
  expect(note(255)).toBe('كتبتها هناك');
  expect(useHifz.getState().st.ranges).toMatchObject([{ a: 0, b: 6 }]);
  const [old] = await readOldNotes();
  await restoreNote(old);
  expect(note(255)).toBe('كتبتها هنا');
  expect(await readOldNotes()).toEqual([]);
});

test('one account never sees or sends another’s on the same phone', async () => {
  await enter('u1');
  let answer = () => {};
  mockSync.mockImplementationOnce((u: string, b: Batch) => new Promise((r) => (answer = () => void says({ docs: [{ kind: 'note', key: '9', at: 1, rev: 1, body: { t: '', n: 'لغيره', d: 1 } }] })(u, b).then(r))));
  await write(255, 'للأول');
  await pass(2_000);
  stopSync(); // signed out with the answer still on its way
  await enter('u2');
  answer();
  await pass(1);
  expect(useHifz.getState().docs.size).toBe(0);
  await write(1, 'للثاني');
  await pass(2_000);
  expect(mockSync.mock.calls.filter(([u]) => u === 'u2').flatMap(([, b]) => b.docs.map((d: { key: string }) => d.key))).toEqual(['1']);
  await enter('u1');
  expect([note(255), note(1)]).toEqual(['للأول', undefined]);
});

describe('a guest who signs in to an account they had', () => {
  beforeEach(async () => {
    await enter('g', true);
    await review();
    await write(255, 'ضيف');
    await enter('u1');
  });
  test('is asked; yes: it joins the account, giving way to what is there, and leaves the guest', async () => {
    expect(z().offer).toEqual({ uid: 'g', n: 2 });
    expect(useHifz.getState().events).toEqual([]);
    await answerOffer(true);
    await pass(2_000);
    expect([useHifz.getState().events.length, note(255)]).toEqual([1, 'ضيف']);
    expect(mockSync.mock.calls.at(-1)![1].docs).toMatchObject([{ key: '255', at: 0 }]);
    await enter('g', true);
    expect(useHifz.getState().events).toEqual([]);
  });
  test('no: it stays with the guest, and is not asked again until the guest did more', async () => {
    await answerOffer(false);
    for (const more of [false, true]) {
      await enter('g', true);
      expect(note(255)).toBe('ضيف');
      if (more) await review();
      await enter('u1');
      expect(z().offer?.n).toBe(more ? 3 : undefined);
    }
  });
});
test('a guest who became this account, or another one, is not offered to anybody', async () => {
  await enter('g', true);
  await review();
  await noteAccount('g', false);
  await pass(1);
  await enter('u2');
  expect(z().offer).toBeNull();
  await enter('g2', true);
  await review();
  await forgetGuest(); // registered while no screen of the module was open
  await enter('u2');
  expect(z().offer).toBeNull();
});

test('signing out: five seconds at most, and what is left is counted and stays', async () => {
  await enter('u1');
  expect(await lastCall()).toBe(0);
  await review();
  expect(await lastCall()).toBe(0); // it went through
  mockSync.mockImplementation(() => new Promise(() => {}));
  await review();
  const left = lastCall();
  await pass(5_000);
  expect(await left).toBe(1);
  stopSync();
  closeHifz();
  await openHifz('u1');
  expect(useHifz.getState().events).toHaveLength(2);
});

test('deleting the account deletes its file', async () => {
  await enter('u1');
  await review();
  await forgetAccount('u1');
  expect(mockFiles.u1).toBeUndefined();
  expect([z().state, useHifz.getState().status]).toEqual(['off', 'off']);
});
