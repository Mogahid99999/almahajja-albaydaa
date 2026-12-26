import { Platform } from 'react-native';

const mockMode = jest.fn(async (_: object) => {});
const mockTake = jest.fn(async (_: string) => {});
jest.mock('expo-audio', () => ({ setAudioModeAsync: (m: object) => mockMode(m) }));
jest.mock('@/lib/audioOwner', () => ({ takeAudio: (k: string) => mockTake(k) }));

import { closeMic, openMic } from '../micMode';

const was = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers();
  mockMode.mockClear();
  mockTake.mockClear();
});
afterEach(() => {
  Platform.OS = was;
  jest.useRealTimers();
});

it('sets the iPhone to record and play before a take, and back to playing after it', async () => {
  Platform.OS = 'ios';
  await openMic();
  expect(mockTake).toHaveBeenCalledWith('recording');
  expect(mockMode).toHaveBeenLastCalledWith({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
  closeMic(() => true);
  jest.runAllTimers();
  expect(mockMode).toHaveBeenLastCalledWith(expect.objectContaining({ allowsRecording: false, shouldPlayInBackground: true }));
});

it('leaves the mode alone when another take has begun meanwhile', () => {
  Platform.OS = 'ios';
  closeMic(() => false);
  jest.runAllTimers();
  expect(mockMode).not.toHaveBeenCalled();
});

it('does nothing on Android', async () => {
  Platform.OS = 'android';
  await openMic();
  closeMic(() => true);
  jest.runAllTimers();
  expect(mockMode).not.toHaveBeenCalled();
  expect(mockTake).not.toHaveBeenCalled();
});
