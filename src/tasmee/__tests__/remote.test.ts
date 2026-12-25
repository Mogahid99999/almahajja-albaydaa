/** The dashboard's settings on the phone (0195): never a broken session because of one, and off until the server has said on. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getTasmeeRemote } from '@/api/tasmeeAi';

import { OWN, phoneMay, readRemote, refreshRemote, remoteNow, resetRemote } from '../remote';

jest.mock('@/api/tasmeeAi', () => ({ getTasmeeRemote: jest.fn() }));
const get = getTasmeeRemote as jest.Mock;
const SENT = { id: 7, on: true, ask: true, collect: true, lenient: 1, letters: false, madd: true, skip: [[261, 3]], models: ['SM-A045F'], ram: 2700, app: '1.3.0', texts: { title: ' عنوان ' }, off: ['ios'] };

beforeEach(async () => {
  resetRemote();
  await AsyncStorage.clear();
  get.mockReset();
});

it('reads what the server sends, and replaces what is wrong or missing with the app’s own', () => {
  expect(readRemote(SENT)).toEqual({ ...SENT, texts: { title: 'عنوان' } });
  for (const bad of [null, undefined, 'x', [], 5]) expect(readRemote(bad)).toEqual(OWN);
  expect(readRemote({ on: 'yes', lenient: 9, skip: [[1], ['a', 2], [3, 4]], models: [1, 'M'], ram: -5, app: 'abc', texts: { title: '', body: 'x'.repeat(401), evil: 'y', stop: 5 }, letters: null, off: ['web', 3, 'ios'] }))
    .toEqual({ ...OWN, skip: [[3, 4]], models: ['M'], off: ['ios'] });
  // Saved before 0197: open on both.
  expect(readRemote({ ...SENT, off: undefined }).off).toEqual([]);
});

it('a phone is held back by its model, its memory or its version — never by what is not known of it', () => {
  const r = readRemote(SENT);
  const good = { model: 'M', ram: 4000, app: '1.3.0', sys: 'android' };
  expect(phoneMay(r, good)).toBe(true);
  expect(phoneMay(r, { ...good, model: 'sm-a045f ' })).toBe(false);
  expect(phoneMay(r, { ...good, ram: 2000 })).toBe(false);
  expect(phoneMay(r, { ...good, app: '1.2.10' })).toBe(false);
  expect(phoneMay(r, { ...good, app: '1.10.0' })).toBe(true);
  expect(phoneMay(r, { model: null, ram: null, app: null, sys: 'android' })).toBe(true);
});

it('closed on iPhone alone, it stays open on Android, and the other way round', () => {
  const on = (off: string[], sys: string) => phoneMay(readRemote({ on: true, off }), { model: null, ram: null, app: null, sys });
  expect([on(['ios'], 'ios'), on(['ios'], 'android')]).toEqual([false, true]);
  expect([on(['android'], 'ios'), on(['android'], 'android')]).toEqual([true, false]);
  expect([on([], 'ios'), on(['android', 'ios'], 'ios')]).toEqual([true, false]);
});

it('is off until the server answers, holds its last answer offline, and asks again only after a while', async () => {
  get.mockRejectedValueOnce(new Error('offline'));
  await refreshRemote();
  expect(remoteNow().on).toBe(false);
  get.mockResolvedValue(SENT);
  await refreshRemote();
  expect(remoteNow()).toMatchObject({ on: true, lenient: 1 });
  await refreshRemote();
  expect(get).toHaveBeenCalledTimes(2);
  // The app opened again without a connection.
  resetRemote();
  get.mockReset().mockRejectedValue(new Error('offline'));
  await refreshRemote();
  expect(remoteNow()).toMatchObject({ id: 7, on: true });
  // Turned off from the dashboard.
  get.mockReset().mockResolvedValue({ ...SENT, id: 8, on: false });
  await refreshRemote(true);
  expect(remoteNow().on).toBe(false);
});

it('an empty answer changes nothing', async () => {
  get.mockResolvedValueOnce(SENT);
  await refreshRemote();
  get.mockResolvedValueOnce(null);
  await refreshRemote(true);
  expect(remoteNow().on).toBe(true);
});
