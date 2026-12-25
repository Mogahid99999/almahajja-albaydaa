/** The take on an iPhone: the sound is made ready before the microphone, and leaving the app ends the take unjudged. */
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

const mockCalls: string[] = [];
const mockOn: Record<string, (e: unknown) => void> = {};
jest.mock('../../../modules/quranlab-tasmee', () => ({
  quranLabTasmee: {
    addListener: (k: string, f: (e: unknown) => void) => { mockOn[k] = f; return { remove: () => {} }; },
    start: async () => { mockCalls.push('start'); return { chunkMs: 320 }; },
    finish: async () => { mockCalls.push('finish'); return null; },
    cancel: () => { mockCalls.push('cancel'); },
    judge: async () => ({ segments: [], wordTaus: {} }),
  },
}));
jest.mock('expo-audio', () => ({
  getRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async (m: { allowsRecording: boolean }) => { mockCalls.push(m.allowsRecording ? 'record' : 'play'); },
}));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} }));
jest.mock('@/lib/audioOwner', () => ({ takeAudio: async () => {} }));
jest.mock('../engine', () => ({
  SITE_PRESET: 'strict', whoNow: () => null,
  engineReady: async () => ({ blank: 0, wordBar: 1, tokens: ['', '|', 'ب'] }),
  loadPassage: async () => [{ g: 0, w: 0, text: 'ب', ayah: 0, forms: [[2]], wasl: [false], madd: [] }],
}));
jest.mock('../usage', () => ({ noteTasmee: async () => {} }));
jest.mock('../share', () => ({ ...jest.requireActual('../share'), shareTake: async () => {}, shareFail: async () => {} }));
jest.mock('../say', () => ({ canSay: () => false, say: async () => {}, stopSaying: () => {}, spotOf: () => null }));

/* eslint-disable import/first */
import { AppState } from 'react-native';
import { OFF_LEFT, useListen } from '../useListen';
/* eslint-enable import/first */

const was = Platform.OS;
beforeEach(() => { mockCalls.length = 0; Platform.OS = 'ios'; Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true }); });
afterEach(() => { Platform.OS = was; });
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

// The sound goes back a moment after a take: not into another test.
afterEach(() => wait(450));

it('makes the sound ready, then listens, and gives the sound back to playing after «انتهيت»', async () => {
  const { result } = await renderHook(() => useListen(0, 0));
  await act(async () => { await result.current.start(); });
  expect(result.current.phase).toBe('on');
  expect(mockCalls).toEqual(['record', 'start']);
  await act(async () => { await result.current.finish(); });
  await wait(450);
  expect(result.current.phase).toBe('done');
  expect(mockCalls).toEqual(['record', 'start', 'finish', 'play']);
});

it('gives the take up when the module tells that the app was left', async () => {
  const { result } = await renderHook(() => useListen(0, 0));
  await act(async () => { await result.current.start(); });
  await act(async () => { mockOn.onEvent({ type: 'ended', reason: 'background', error: null }); });
  expect(result.current.phase).toBe('off');
  expect(result.current.offReason).toBe(OFF_LEFT);
  expect(mockCalls).not.toContain('finish');
});

it('judges what was heard when a call takes the microphone', async () => {
  const { result } = await renderHook(() => useListen(0, 0));
  await act(async () => { await result.current.start(); });
  await act(async () => { mockOn.onEvent({ type: 'ended', reason: 'error', error: 'microphone_unavailable' }); });
  await wait(80);
  expect(result.current.phase).toBe('done');
});
