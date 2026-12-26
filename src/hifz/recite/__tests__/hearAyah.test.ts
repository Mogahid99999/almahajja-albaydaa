/**
 * «اسمع القارئ» in a note of the smart تسميع did nothing: the list of reciters is asked for
 * by the listening bar, and the note's sheet has none. The regression: it is asked for here.
 */
const mockList = { open: false, opened: 0 };
const mockOnce = jest.fn(async (..._: unknown[]) => {});
const mockSet = jest.fn();
const mockNow = { state: 'idle', g: 0 };
const mockPlayer = { on: null as null | ((s: object) => void), seekTo: jest.fn(async (_: number) => {}), setPlaybackRate: jest.fn(), play: jest.fn(), remove: jest.fn(), addListener(_: string, f: (s: object) => void) { this.on = f; } };
jest.mock('expo-audio', () => ({ createAudioPlayer: () => mockPlayer, setAudioModeAsync: async () => {} }));
jest.mock('@/lib/audioOwner', () => ({ registerAudioOwner: () => () => {}, takeAudio: () => null }));
jest.mock('../files', () => ({
  openRecite: jest.fn(async () => { mockList.open = true; mockList.opened++; }),
  current: () => (mockList.open ? { id: 'r1', name: 'قارئ' } : null),
  useRecite: () => null,
  canListen: () => true,
  indexOf: async () => ({}),
  clip: async () => ({ uri: 'file:///a.mp3', ms: 10_000 }),
}));
jest.mock('../listen', () => ({
  listenOnce: (...a: unknown[]) => mockOnce(...a),
  stopListening: () => {},
  useListening: Object.assign(() => null, { setState: (x: { state: string; g: number }) => { Object.assign(mockNow, x); mockSet(x); }, getState: () => mockNow }),
}));

/* eslint-disable import/first */
import { useHifz } from '../../store';
import { hearAyah } from '../once';
/* eslint-enable import/first */

beforeEach(() => {
  mockList.open = false;
  mockList.opened = 0;
  mockOnce.mockClear();
  mockSet.mockClear();
});

it('asks for the list of reciters first, then recites that ayah once at the student\'s speed', async () => {
  useHifz.setState({ prefs: { ...useHifz.getState().prefs, hear: { who: null, loop: 'passage', n: 7, gap: 2, speed: 0.75, show: true } } });
  await hearAyah(6200);
  expect(mockList.opened).toBe(1);
  expect(mockOnce).toHaveBeenCalledWith({ id: 'r1', name: 'قارئ' }, 6200, 0.75);
  expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ state: 'wait', g: 6200 }));
});

it('says it failed when there is no reciter to be had', async () => {
  const files = jest.requireMock('../files') as { openRecite: jest.Mock };
  files.openRecite.mockImplementationOnce(async () => {});
  await hearAyah(6200);
  expect(mockOnce).not.toHaveBeenCalled();
  expect(mockSet).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'failed' }));
});

it('begins a little before the word when the note is far into its ayah', async () => {
  await hearAyah(6200, 0.4);
  expect(mockOnce).not.toHaveBeenCalled();
  mockPlayer.on?.({ isLoaded: true });
  await Promise.resolve();
  await Promise.resolve();
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(4);
  expect(mockPlayer.play).toHaveBeenCalled();
  expect(mockSet).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'on', g: 6200 }));
});
