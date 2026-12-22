/**
 * Instant mic without an audio cut (owner 2026-12-14): «مجرد الضغط يفتح بكسر من
 * الثانية … حتى لو تم منح اي شخص من المستمعين صلاحية تحدث».
 *
 *  - the speaking-profile switch restarts WebRTC playout ON THE PHONE (native
 *    LiveAudio.restartPlayout, ~0.1 s) instead of unsubscribing every remote
 *    track over the network (1–2 s of silence); an older binary without the
 *    module falls back to the network re-subscribe;
 *  - whoever may speak gets a MUTED mic published ahead of time, so a tap is an
 *    unmute — but only when the OS permission is already granted: joining never
 *    pops a permission dialog.
 * Fakes stand in for livekit-client (the SDK never loads in Jest).
 */
import type * as LK from 'livekit-client';

const mockNative: { restartPlayout: jest.Mock } = { restartPlayout: jest.fn() };
let mockHasNative = true;
jest.mock('expo-modules-core', () => ({
  ...jest.requireActual('expo-modules-core'),
  requireOptionalNativeModule: (name: string) => (name === 'LiveAudio' && mockHasNative ? mockNative : null),
}));

const mockAudioPerm = { granted: true };
const mockRequestRecording = jest.fn();
jest.mock('expo-audio', () => ({
  getRecordingPermissionsAsync: jest.fn(async () => ({ granted: mockAudioPerm.granted, status: mockAudioPerm.granted ? 'granted' : 'denied' })),
  requestRecordingPermissionsAsync: mockRequestRecording,
}));

import { AppState } from 'react-native';

import { micPermissionGranted, prewarmMic, refreshPlayout, serialAudio, startPrewarm, waitForPrewarm } from '@/lib/liveClient';

type FakePub = { isSubscribed: boolean; track: object | undefined; setSubscribed: jest.Mock };
function pub(): FakePub {
  const p: FakePub = {
    isSubscribed: true,
    track: {},
    setSubscribed: jest.fn((on: boolean) => {
      if (on) return;
      setTimeout(() => {
        p.track = undefined;
        p.isSubscribed = false;
      }, 300);
    }),
  };
  return p;
}
function roomWith(...pubs: FakePub[]): LK.Room {
  return {
    remoteParticipants: new Map([['p0', { audioTrackPublications: new Map(pubs.map((x, j) => [`t${j}`, x])) }]]),
  } as unknown as LK.Room;
}

describe('refreshPlayout', () => {
  beforeEach(() => {
    mockHasNative = true;
    mockNative.restartPlayout.mockReset();
  });

  test('restarts playout locally and never unsubscribes the room', async () => {
    mockNative.restartPlayout.mockResolvedValue(true);
    const sheikh = pub();
    await refreshPlayout(roomWith(sheikh));
    expect(mockNative.restartPlayout).toHaveBeenCalledTimes(1);
    expect(sheikh.setSubscribed).not.toHaveBeenCalled();
  });

  test('falls back to re-subscribing when the native restart fails', async () => {
    jest.useFakeTimers();
    try {
      mockNative.restartPlayout.mockResolvedValue(false);
      const sheikh = pub();
      const done = refreshPlayout(roomWith(sheikh));
      await jest.advanceTimersByTimeAsync(1000);
      await done;
      expect(sheikh.setSubscribed).toHaveBeenCalledWith(false);
      expect(sheikh.setSubscribed).toHaveBeenLastCalledWith(true);
    } finally {
      jest.useRealTimers();
    }
  });

  test('an older binary without the module re-subscribes (OTA on 1.1.8 / 1.1.9)', async () => {
    jest.useFakeTimers();
    try {
      mockHasNative = false;
      const sheikh = pub();
      const done = refreshPlayout(roomWith(sheikh));
      await jest.advanceTimersByTimeAsync(1000);
      await done;
      expect(sheikh.setSubscribed).toHaveBeenCalledWith(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('micPermissionGranted — never asks', () => {
  test('granted → true, and no dialog', async () => {
    mockAudioPerm.granted = true;
    await expect(micPermissionGranted()).resolves.toBe(true);
    expect(mockRequestRecording).not.toHaveBeenCalled();
  });
  test('not granted → false, and no dialog', async () => {
    mockAudioPerm.granted = false;
    await expect(micPermissionGranted()).resolves.toBe(false);
    expect(mockRequestRecording).not.toHaveBeenCalled();
  });
});

describe('prewarmMic', () => {
  function fakes() {
    const calls: string[] = [];
    const track = {
      mute: jest.fn(async () => calls.push('mute')),
      stop: jest.fn(),
    };
    const lk = {
      createLocalAudioTrack: jest.fn(async () => {
        calls.push('create');
        return track;
      }),
      AudioPresets: { speech: {} },
      Track: { Source: { Microphone: 'microphone' } },
    };
    const room = {
      localParticipant: {
        permissions: { canPublish: true },
        getTrackPublication: jest.fn(() => undefined),
        publishTrack: jest.fn(async () => calls.push('publish')),
      },
    };
    const r = { room, micWanted: 'off' as 'off' | 'muted' | 'on', selfMuting: false, sink: { patch: jest.fn(), event: jest.fn() } };
    return { calls, track, lk, room, r };
  }

  test('a moderator / promoted listener gets a MUTED mic ready, then «micReady»', async () => {
    mockAudioPerm.granted = true;
    const f = fakes();
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
    expect(f.calls).toEqual(['create', 'mute', 'publish']);
    expect(f.r.micWanted).toBe('muted');
    expect(f.r.sink.event).toHaveBeenCalledWith({ type: 'micReady' });
  });

  test('no OS permission yet → nothing is published (the first tap asks, as before)', async () => {
    mockAudioPerm.granted = false;
    const f = fakes();
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
    expect(f.lk.createLocalAudioTrack).not.toHaveBeenCalled();
    expect(f.r.micWanted).toBe('off');
    expect(f.r.sink.event).not.toHaveBeenCalled();
  });

  test('a mic already published (or wanted) is left alone', async () => {
    mockAudioPerm.granted = true;
    const f = fakes();
    f.r.micWanted = 'on';
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
    expect(f.lk.createLocalAudioTrack).not.toHaveBeenCalled();
  });

  test('left the room meanwhile → the track is stopped, never published', async () => {
    mockAudioPerm.granted = true;
    const f = fakes();
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => false });
    expect(f.room.localParticipant.publishTrack).not.toHaveBeenCalled();
    expect(f.r.micWanted).toBe('off');
  });
});


describe('review fixes', () => {
  function fakes2() {
    const track = { mute: jest.fn(async () => undefined), stop: jest.fn() };
    const lk = {
      createLocalAudioTrack: jest.fn(async () => track),
      AudioPresets: { speech: {} },
      Track: { Source: { Microphone: 'microphone' } },
    };
    const room = {
      localParticipant: {
        permissions: { canPublish: true } as { canPublish: boolean },
        getTrackPublication: jest.fn(() => undefined),
        publishTrack: jest.fn(async () => undefined),
      },
    };
    const r = { room, micWanted: 'off' as 'off' | 'muted' | 'on', selfMuting: false, prewarm: null as Promise<void> | null, sink: { patch: jest.fn(), event: jest.fn() } };
    return { track, lk, room, r };
  }

  test('I3: demoted while the mic is being prepared → never published, capture stopped', async () => {
    mockAudioPerm.granted = true;
    const f = fakes2();
    f.lk.createLocalAudioTrack.mockImplementation(async () => {
      f.room.localParticipant.permissions.canPublish = false; // the demotion lands meanwhile
      return f.track;
    });
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
    expect(f.room.localParticipant.publishTrack).not.toHaveBeenCalled();
    expect(f.track.stop).toHaveBeenCalled();
    expect(f.r.micWanted).toBe('off');
  });

  test('I3: a refused publish stops the capture (no mic left on)', async () => {
    mockAudioPerm.granted = true;
    const f = fakes2();
    f.room.localParticipant.publishTrack.mockRejectedValue(new Error('insufficient permissions'));
    await prewarmMic(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
    expect(f.track.stop).toHaveBeenCalled();
    expect(f.r.micWanted).toBe('off');
    expect(f.r.sink.event).not.toHaveBeenCalled();
  });

  test('I4: a tap never waits more than the bound for a hung preparation', async () => {
    jest.useFakeTimers();
    try {
      const r = { prewarm: new Promise<void>(() => undefined) as Promise<void> | null };
      let done = false;
      void waitForPrewarm(r as never, 5000).then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(5000);
      expect(done).toBe(true);
      expect(r.prewarm).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  test('I5: never prepared from the background — waits for the app to come back', async () => {
    mockAudioPerm.granted = true;
    const f = fakes2();
    let listener: ((s: string) => void) | null = null;
    const remove = jest.fn();
    const app = AppState as unknown as { currentState: string };
    const was = app.currentState;
    app.currentState = 'background';
    const spyAdd = jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, fn) => {
      listener = fn as (s: string) => void;
      return { remove } as never;
    });
    try {
      startPrewarm(f.r as never, f.room as never, { lk: f.lk as never, isCurrent: () => true });
      expect(f.r.prewarm).toBeNull();
      expect(f.lk.createLocalAudioTrack).not.toHaveBeenCalled();
      app.currentState = 'active';
      listener!('active');
      await f.r.prewarm;
      expect(f.lk.createLocalAudioTrack).toHaveBeenCalled();
      expect(remove).toHaveBeenCalled();
    } finally {
      app.currentState = was;
      spyAdd.mockRestore();
    }
  });

  test('I2: audio-session steps never overlap (a leave waits for a running switch)', async () => {
    const order: string[] = [];
    let release!: () => void;
    const first = serialAudio(async () => {
      order.push('switch:start');
      await new Promise<void>((r) => (release = r));
      order.push('switch:end');
    });
    const second = serialAudio(async () => {
      order.push('leave');
    });
    await Promise.resolve();
    expect(order).toEqual(['switch:start']);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['switch:start', 'switch:end', 'leave']);
  });
});
