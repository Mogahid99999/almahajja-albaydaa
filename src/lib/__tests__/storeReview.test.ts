import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

import {
  ASK_GAP_DAYS,
  MIN_LIVE_MS,
  LISTEN_MS,
  followListeningForReview,
  followLiveForReview,
  inLiveNow,
  mayAskOfficial,
  mayAskOver,
  noteReviewMoment,
  reviewPath,
  resetStoreReviewSession,
  setStoreReviewBlocker,
} from '../storeReview';

const mockRequestReview = jest.fn(async () => undefined);
jest.mock('expo-modules-core', () => {
  // storeReview subscribes as it loads: its listener is caught here, before that.
  jest
    .spyOn(jest.requireActual('react-native').AppState, 'addEventListener')
    .mockImplementation(() => ({ remove: () => undefined }));
  return {
    ...jest.requireActual('expo-modules-core'),
    requireOptionalNativeModule: () => ({
      isAvailableAsync: async () => true,
      requestReview: () => mockRequestReview(),
    }),
  };
});

const listeners = (AppState.addEventListener as jest.Mock).mock.calls.map((c) => c[1] as (s: string) => void);

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 18);
const base = { now, lastAsked: null };

const go = (state: 'active' | 'background') => {
  (AppState as { currentState: string }).currentState = state;
  listeners.forEach((l) => l(state));
};
const settle = () => jest.advanceTimersByTimeAsync(3000);

describe('official store review window: asked rarely, only after real use (Google/Apple policy)', () => {
  it('asks who was never asked — the moment itself is the proof of use', () => {
    expect(mayAskOfficial(base)).toBe(true);
  });
  it(`does not ask again within ${ASK_GAP_DAYS} days, then may`, () => {
    expect(mayAskOfficial({ ...base, lastAsked: now - (ASK_GAP_DAYS - 1) * DAY })).toBe(false);
    expect(mayAskOfficial({ ...base, lastAsked: now - ASK_GAP_DAYS * DAY })).toBe(true);
  });
});

describe('when the window is asked for', () => {
  let busy = false;
  beforeEach(async () => {
    jest.useFakeTimers();
    busy = false;
    setStoreReviewBlocker(() => busy);
    resetStoreReviewSession();
    mockRequestReview.mockClear();
    await AsyncStorage.clear();
    go('active');
  });
  afterEach(() => jest.useRealTimers());

  it('a lecture completed with the app in front', async () => {
    noteReviewMoment();
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('a lecture completed with the screen off: on the return to the app, once', async () => {
    go('background');
    noteReviewMoment();
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    go('active');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
    noteReviewMoment();
    go('active');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('returning without a completed lecture asks nothing', async () => {
    go('background');
    go('active');
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('another window on screen: waits for a later return', async () => {
    busy = true;
    noteReviewMoment();
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    busy = false;
    go('active');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('a live: after leaving it, never during it', async () => {
    followLiveForReview({ inSession: true, connected: true }, now);
    followLiveForReview({ inSession: true, connected: false }, now + MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    followLiveForReview({ inSession: false, connected: false }, now + MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('the sheikh ends it: on «انتهى المجلس» itself, before he leaves the screen', async () => {
    const tell = (conn: string, at: number) => followLiveForReview({ inSession: inLiveNow({ session: {}, conn }), connected: conn === 'ok' }, at);
    reviewPath('/live/7');
    tell('ok', now);
    tell('reconnecting', now + MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    tell('ended', now + MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('it ended with the screen off: on the return to that screen', async () => {
    reviewPath('/live/7');
    followLiveForReview({ inSession: true, connected: true }, now);
    go('background');
    followLiveForReview({ inSession: false, connected: false }, now + MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    go('active');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('something else noted before is not asked while he is about to enter a live', async () => {
    reviewPath('/live/7');
    noteReviewMoment();
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('a short look at a live, or a join that failed, asks nothing', async () => {
    followLiveForReview({ inSession: true, connected: true }, now);
    followLiveForReview({ inSession: false, connected: false }, now + MIN_LIVE_MS - 1);
    followLiveForReview({ inSession: true, connected: false }, now);
    followLiveForReview({ inSession: false, connected: false }, now + 10 * MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  /** The player's word once a second. */
  const listen = (ms: number, from = now) => {
    for (let t = 0; t <= ms; t += 1000) followListeningForReview(true, from + t);
  };

  it('ten minutes of a lecture: while it plays, with the screen on', async () => {
    listen(LISTEN_MS - 1000);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    listen(2000, now + LISTEN_MS);
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('ten minutes with the screen off: on the return to the app', async () => {
    go('background');
    listen(LISTEN_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    go('active');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('time paused is not listening', async () => {
    followListeningForReview(true, now);
    followListeningForReview(false, now + 1000);
    followListeningForReview(true, now + LISTEN_MS);
    followListeningForReview(true, now + 3 * LISTEN_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('the Quran read or recited: never over it, but once he has left it', async () => {
    reviewPath('/mushaf/read');
    noteReviewMoment();
    await settle();
    go('active');
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
    reviewPath('/mushaf');
    await settle();
    expect(mockRequestReview).toHaveBeenCalledTimes(1);
  });

  it('asked within the last months: nothing, whatever he does', async () => {
    await AsyncStorage.setItem('riwaq-store-review-last-asked', String(Date.now() - 5 * DAY));
    listen(LISTEN_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });
});

describe('the screens it is never shown over', () => {
  it('reciting, a test, a live, writing', () => {
    for (const p of ['/mushaf/read', '/hifz/session', '/hifz/pair', '/hifz/exam', '/hifz/quiz', '/quiz-attempt/4', '/live/2', '/register', '/sign-in', '/edit-profile', '/lecture-note/1', '/questions', '/admin/users', '/sheikh']) expect([p, mayAskOver(p)]).toEqual([p, false]);
  });
  it('and those it may be shown over', () => {
    for (const p of ['/', '/player/3', '/section/1', '/journey', '/mushaf', '/hifz', '/hifz/exams', '/hifz/exam-result', '/quiz-result/4', '/sheikh-info', '/downloads', '/profile']) expect([p, mayAskOver(p)]).toEqual([p, true]);
  });
});
