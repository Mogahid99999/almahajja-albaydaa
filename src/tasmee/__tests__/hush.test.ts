/**
 * The app's own voice must not reach the engine (owner's trials of 2026-12-26): a word said right
 * after the same word was often not heard at all, and the student was stuck after a correction.
 */
type Status = { isLoaded?: boolean; didJustFinish?: boolean };
const mockPlayers: { uri: string; played: boolean; on: (s: Status) => void }[] = [];
const mockClip = { get: (uri: string): Promise<string> => Promise.resolve(uri) };
jest.mock('expo-audio', () => ({
  setAudioModeAsync: async () => {},
  createAudioPlayer: ({ uri }: { uri: string }) => {
    const p = { uri, played: false, on: (_: Status) => {} };
    mockPlayers.push(p);
    return { addListener: (_: string, f: (s: Status) => void) => { p.on = f; }, play: () => { p.played = true; }, remove: () => {} };
  },
}));
jest.mock('../words', () => ({ canSay: () => true, spotOf: () => null, wordClip: (s: { n: number }) => mockClip.get(`w${s.n}`) }));

/* eslint-disable import/first */
import { say, stopSaying } from '../say';
/* eslint-enable import/first */

const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
beforeEach(() => { mockPlayers.length = 0; mockClip.get = (uri) => Promise.resolve(uri); jest.useFakeTimers(); });
afterEach(() => { stopSaying(); jest.useRealTimers(); });

it('is silent to the engine from the first word until the last has ended, not in between', async () => {
  const told: boolean[] = [];
  let done = false;
  void say([{ g: 0, n: 1 }, { g: 0, n: 2 }], (on) => told.push(on)).then(() => { done = true; });
  await settle();
  expect(told).toEqual([]);
  mockPlayers[0].on({ isLoaded: true });
  expect(told).toEqual([true]);
  expect(mockPlayers[0].played).toBe(true);
  mockPlayers[0].on({ didJustFinish: true });
  jest.advanceTimersByTime(250);
  await settle();
  mockPlayers[1].on({ isLoaded: true });
  expect(told).toEqual([true]);
  mockPlayers[1].on({ didJustFinish: true });
  await settle();
  expect(told).toEqual([true, false]);
  expect(done).toBe(true);
});

it('keeps hearing the student while the word is still being fetched, and when it never comes', async () => {
  mockClip.get = () => new Promise(() => {});
  const told: boolean[] = [];
  let done = false;
  void say([{ g: 0, n: 1 }], (on) => told.push(on)).then(() => { done = true; });
  await settle();
  jest.advanceTimersByTime(8000);
  await settle();
  expect(told).toEqual([]);
  expect(done).toBe(true);
});

it('hears again when a word is stopped or never tells of its end', async () => {
  const told: boolean[] = [];
  void say([{ g: 0, n: 1 }], (on) => told.push(on));
  await settle();
  mockPlayers[0].on({ isLoaded: true });
  stopSaying();
  expect(told).toEqual([true, false]);
  void say([{ g: 0, n: 2 }], (on) => told.push(on));
  await settle();
  mockPlayers[1].on({ isLoaded: true });
  jest.advanceTimersByTime(8000);
  await settle();
  expect(told).toEqual([true, false, true, false]);
});
