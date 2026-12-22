/**
 * A send that never settles must not hold the queue until the app is restarted
 * (a finished wird day once reached the server only after a force-stop).
 */
const mockRecord = jest.fn<Promise<void>, [string]>();
jest.mock('@/api/journey', () => ({
  recordQuranWirdDay: (day: string) => mockRecord(day),
  setWeeklyGoal: jest.fn(),
}));
jest.mock('@/api/progress', () => ({ replayActivity: jest.fn() }));
jest.mock('@/api/bookmarks', () => ({ replayBookmark: jest.fn() }));
jest.mock('@/api/notes', () => ({ saveMyNote: jest.fn() }));
const mockRecover = jest.fn(async () => false);
jest.mock('@/lib/quizSync', () => ({
  recoverQuizAttempts: () => mockRecover(),
  setQuizFlushTrigger: jest.fn(),
  syncQuizAttempt: jest.fn(),
}));
jest.mock('@/lib/connectivity', () => ({ isOnline: async () => true, onReconnect: jest.fn() }));
jest.mock('@/lib/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));

import { flushOutbox, SEND_TIMEOUT_MS } from '../outbox';
import { clearQueue, enqueueWirdDay, loadQueue } from '../outboxQueue';

const never = () => new Promise<never>(() => {});

beforeEach(async () => {
  await clearQueue();
  mockRecord.mockReset();
  mockRecover.mockReset().mockResolvedValue(false);
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

test('a hung send is given up after 20 seconds, its entry kept, and the next flush sends it', async () => {
  await enqueueWirdDay('2026-12-17');
  mockRecord.mockImplementationOnce(never).mockResolvedValue(undefined);

  const first = flushOutbox();
  await jest.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
  await first;
  expect(SEND_TIMEOUT_MS).toBe(20_000);
  expect(await loadQueue()).toHaveLength(1);

  await flushOutbox();
  expect(mockRecord).toHaveBeenCalledTimes(2);
  expect(await loadQueue()).toHaveLength(0);
});

test('a hung quiz recovery does not hold the rest of the queue', async () => {
  await enqueueWirdDay('2026-12-17');
  mockRecord.mockResolvedValue(undefined);
  mockRecover.mockImplementationOnce(never);

  const run = flushOutbox();
  await jest.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
  await run;
  expect(await loadQueue()).toHaveLength(0);
});

test('a send that finishes in time leaves no timer behind', async () => {
  await enqueueWirdDay('2026-12-17');
  mockRecord.mockResolvedValue(undefined);
  await flushOutbox();
  expect(jest.getTimerCount()).toBe(0); // the heartbeat stops with the queue empty
});
