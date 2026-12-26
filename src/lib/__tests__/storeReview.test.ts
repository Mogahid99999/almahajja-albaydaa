import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';

import {
  ASK_GAP_DAYS,
  MIN_LIVE_MS,
  MIN_USAGE_SECONDS,
  followLiveForReview,
  mayAskOfficial,
  noteReviewMoment,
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
const base = { now, lastAsked: null, usageSeconds: MIN_USAGE_SECONDS };

const go = (state: 'active' | 'background') => {
  (AppState as { currentState: string }).currentState = state;
  listeners.forEach((l) => l(state));
};
const settle = () => jest.advanceTimersByTimeAsync(3000);

describe('official store review window: asked rarely, only after real use (Google/Apple policy)', () => {
  it('asks once there is enough use, never asked before — no week of waiting', () => {
    expect(mayAskOfficial(base)).toBe(true);
  });
  it('does not ask before three hours of use', () => {
    expect(mayAskOfficial({ ...base, usageSeconds: MIN_USAGE_SECONDS - 1 })).toBe(false);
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
    await AsyncStorage.setItem('riwaq-usage-seconds', String(MIN_USAGE_SECONDS));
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

  it('a short look at a live, or a join that failed, asks nothing', async () => {
    followLiveForReview({ inSession: true, connected: true }, now);
    followLiveForReview({ inSession: false, connected: false }, now + MIN_LIVE_MS - 1);
    followLiveForReview({ inSession: true, connected: false }, now);
    followLiveForReview({ inSession: false, connected: false }, now + 10 * MIN_LIVE_MS);
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });

  it('less than three hours of use: nothing', async () => {
    await AsyncStorage.setItem('riwaq-usage-seconds', '600');
    noteReviewMoment();
    await settle();
    expect(mockRequestReview).not.toHaveBeenCalled();
  });
});
