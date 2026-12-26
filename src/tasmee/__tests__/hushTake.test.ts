/** A take tells the engine's module when the app speaks; an older build without that goes on as before. */
import { act, renderHook } from '@testing-library/react-native';

const mockHush: unknown[] = [];
const mockSay: { sounding?: (on: boolean) => void } = {};
const mockQl: Record<string, unknown> = {
  addListener: () => ({ remove: () => {} }),
  start: async () => ({ chunkMs: 320 }),
  finish: async () => null,
  cancel: () => {},
};
jest.mock('../../../modules/quranlab-tasmee', () => ({ get quranLabTasmee() { return mockQl; } }));
jest.mock('expo-audio', () => ({ getRecordingPermissionsAsync: async () => ({ granted: true }), setAudioModeAsync: async () => {} }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} }));
jest.mock('../engine', () => ({
  SITE_PRESET: 'strict', whoNow: () => null,
  engineReady: async () => ({ blank: 0, wordBar: 1, tokens: ['', '|', 'ب'] }),
  loadPassage: async () => [{ g: 0, w: 0, text: 'ب', ayah: 0, forms: [[2]], wasl: [false], madd: [] }],
}));
jest.mock('../words', () => ({ ...jest.requireActual('../words'), canSay: () => true }));
jest.mock('../micMode', () => ({ openMic: async () => {}, closeMic: () => {} }));
jest.mock('../keep', () => ({ keepPassage: () => {} }));
jest.mock('../usage', () => ({ noteTasmee: async () => {} }));
jest.mock('../share', () => ({ ...jest.requireActual('../share'), shareTake: async () => {}, shareFail: async () => {} }));
jest.mock('../say', () => ({
  canSay: () => true, stopSaying: () => {}, spotOf: () => ({ g: 0, n: 1 }),
  say: (_: unknown, sounding: (on: boolean) => void) => { mockSay.sounding = sounding; return Promise.resolve(); },
}));

/* eslint-disable import/first */
import { AppState } from 'react-native';
import { useListen } from '../useListen';
/* eslint-enable import/first */

beforeEach(() => { mockHush.length = 0; delete mockSay.sounding; delete mockQl.hush; Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true }); });
const opened = async () => {
  const voice = { open: true, after: 0, words: 1, fix: false, tries: 1 };
  const { result, unmount } = await renderHook(() => useListen(0, 0, { hold: true, again: true }, voice));
  await act(async () => { await result.current.start(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 1200)); });
  return { result, unmount };
};

it('gives the engine silence while the app speaks', async () => {
  mockQl.hush = (on: boolean) => { mockHush.push(on); };
  const { unmount } = await opened();
  expect(mockSay.sounding).toBeDefined();
  mockSay.sounding!(true);
  mockSay.sounding!(false);
  expect(mockHush).toEqual([true, false]);
  await unmount();
});

it('goes on in a build whose module cannot', async () => {
  const { result, unmount } = await opened();
  expect(() => { mockSay.sounding!(true); mockSay.sounding!(false); }).not.toThrow();
  expect(result.current.phase).toBe('on');
  await unmount();
});
