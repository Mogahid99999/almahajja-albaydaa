/** The microphone asked for while the room is still being entered (device check 2026-12-18). */
const mockEnabled = { on: false };
const mockSet = jest.fn(async (on: boolean) => void (mockEnabled.on = on));
let mockConnect: () => void = () => {};
class MockRoom {
  remoteParticipants = new Map();
  localParticipant = { setMicrophoneEnabled: mockSet, get isMicrophoneEnabled() { return mockEnabled.on; }, publishData: jest.fn(async () => {}) };
  on() { return this; }
  connect() { return new Promise<void>((done) => (mockConnect = done)); }
  disconnect = jest.fn(async () => {});
}
jest.mock('@/lib/liveClient', () => ({
  ensureLiveKit: () => ({ lk: { Room: MockRoom, RoomEvent: {}, Track: { Source: { Microphone: 'mic' } } } }),
  configureSpeakingAudio: async () => {},
  stopLiveAudio: async () => {},
}));

// eslint-disable-next-line import/first
import * as voice from '../voice';

const sink = { room: jest.fn(), mate: jest.fn(), hisMic: jest.fn(), mic: jest.fn(), msg: jest.fn() };
afterEach(() => voice.leave());

test('asked before the room exists: opened once inside', async () => {
  await voice.mic(true);
  const entering = voice.enter('wss://x', 't', 24000, sink);
  await Promise.resolve();
  await Promise.resolve();
  mockConnect();
  await entering;
  expect(mockSet).toHaveBeenCalledWith(true, expect.anything(), expect.objectContaining({ dtx: true, red: true }));
  expect(sink.mic).toHaveBeenLastCalledWith(true);
});

test('after leaving, the next session does not open the microphone by itself', async () => {
  mockSet.mockClear();
  await voice.mic(true);
  await voice.leave();
  const entering = voice.enter('wss://x', 't', 24000, sink);
  await Promise.resolve();
  await Promise.resolve();
  mockConnect();
  await entering;
  expect(mockSet).not.toHaveBeenCalled();
});
