/** Failures of the app are told only by who agreed, with the take they happened in, and the app still does with them what it did. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { during, resetCrashes, scrub, watchCrashes } from '../crash';
import { shareCrash } from '../share';

const mockExits = jest.fn();
jest.mock('../../../modules/quranlab-tasmee', () => ({ quranLabTasmee: { lastExits: () => mockExits() } }));
jest.mock('../share', () => ({ shareCrash: jest.fn(), loadShare: jest.fn(async () => {}) }));

const told = shareCrash as jest.Mock;
const before = jest.fn();
let handler: (e: unknown, fatal?: boolean) => void;
const G = globalThis as unknown as { ErrorUtils: unknown };
const old = G.ErrorUtils;
const settle = () => new Promise((r) => setTimeout(r, 5));

beforeEach(async () => {
  resetCrashes();
  told.mockReset();
  before.mockReset();
  mockExits.mockReset().mockReturnValue([]);
  await AsyncStorage.clear();
  handler = before;
  G.ErrorUtils = { getGlobalHandler: () => handler, setGlobalHandler: (h: typeof handler) => { handler = h; } };
});
afterAll(() => { G.ErrorUtils = old; });

it('tells the error, its place and the take under way, once, and hands it on', () => {
  watchCrashes();
  watchCrashes();
  during.take = () => ({ a: 7, b: 292, x: { t: [1, 2, 3] } });
  const e = Object.assign(new Error('A negative value cannot be an index'), { stack: 'RangeError: A negative value\n    at follow (index.js:1:2)\n    at feed (index.js:3:4)' });
  handler(e, true);
  handler(e, true);
  expect(told).toHaveBeenCalledTimes(1);
  expect(told).toHaveBeenCalledWith(7, 292, { said: 'A negative value cannot be an index', stack: '    at follow (index.js:1:2)\n    at feed (index.js:3:4)', fatal: true, of: { t: [1, 2, 3] } });
  expect(before).toHaveBeenCalledTimes(2);
});

it('a fault in the report itself never keeps the error from the app', () => {
  watchCrashes();
  during.take = () => { throw new Error('x'); };
  handler(new Error('y'), false);
  expect(before).toHaveBeenCalledTimes(1);
});

it('leaves out what may be the student\'s own', () => {
  expect(scrub('no user ali@mail.com 0501234567 at https://a.b/c?t=1 eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')).toBe('no user <email> <number> at <url> <key>');
});

it('of how the phone ended the app: only faults, each once, and nothing from before', async () => {
  const exit = (reason: number, at: number) => ({ reason, at, status: 0, importance: 100, pssKb: 2048, rssKb: 0, text: 'x' });
  mockExits.mockReturnValue([exit(5, 10)]);
  watchCrashes();
  await settle();
  expect(told).not.toHaveBeenCalled();
  resetCrashes();
  mockExits.mockReturnValue([exit(2, 40), exit(6, 30), exit(10, 20), exit(5, 10)]);
  watchCrashes();
  await settle();
  expect(told.mock.calls.map(([, , x]) => [x.exit, x.at])).toEqual([[6, 30]]);
  resetCrashes();
  watchCrashes();
  await settle();
  expect(told).toHaveBeenCalledTimes(1);
});
