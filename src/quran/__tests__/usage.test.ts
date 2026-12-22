import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager } from '@tanstack/react-query';

import { sendQuranTouch } from '@/api/quranUsage';

import { flushQuranUsage, markQuran, noteAudio, noteSync, QU, resetQuranUsage, today } from '../usage';

jest.mock('@/api/quranUsage', () => ({ sendQuranTouch: jest.fn() }));
const send = sendQuranTouch as jest.Mock;
const NOW = new Date('2026-12-18T10:00:00');

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  resetQuranUsage();
  await AsyncStorage.clear();
  send.mockReset().mockResolvedValue(undefined);
  onlineManager.setOnline(true);
});
afterEach(() => jest.useRealTimers());

describe('quran usage (0193)', () => {
  it('a bit goes once a day, with the platform, and not again after the server has it', async () => {
    markQuran(QU.MUSHAF, NOW);
    markQuran(QU.MUSHAF, NOW);
    await flushQuranUsage();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ pf: expect.stringMatching(/^[aiw]$/), d: [[today(NOW), 1, 0, 0, 0]], a: [] });
    markQuran(QU.MUSHAF, NOW);
    await flushQuranUsage();
    expect(send).toHaveBeenCalledTimes(1);
    markQuran(QU.DONE, NOW);
    await flushQuranUsage();
    expect(send.mock.calls[1][0].d).toEqual([[today(NOW), 8, 0, 0, 0]]);
  });

  it('offline: nothing is lost, and what failed goes later with what came meanwhile', async () => {
    send.mockRejectedValueOnce(new Error('offline'));
    markQuran(QU.OPEN, NOW);
    noteAudio('maher', { sec: 30.4, kb: 512, dl: 1 }, NOW);
    noteSync(true, 200, NOW);
    await flushQuranUsage();
    noteAudio('maher', { sec: 10 }, NOW);
    noteSync(false, 0, NOW);
    await flushQuranUsage();
    const p = send.mock.calls[1][0];
    expect(p.d).toEqual([[today(NOW), QU.OPEN | QU.LISTEN, 1, 1, 200]]);
    expect(p.a).toEqual([[today(NOW), 'maher', 40, 1, 512, 0]]);
    // A new id each time: a batch sent twice is counted once on the server.
    expect(p.id).not.toBe(send.mock.calls[0][0].id);
  });

  it('kept on the phone between launches until it is sent', async () => {
    send.mockRejectedValueOnce(new Error('offline'));
    markQuran(QU.EXAM, NOW);
    await flushQuranUsage();
    resetQuranUsage();
    await flushQuranUsage();
    expect(send.mock.calls[1][0].d).toEqual([[today(NOW), QU.EXAM, 0, 0, 0]]);
  });

  it('a reciter id that is not one is not sent, and nothing goes while offline', async () => {
    noteAudio('../x', { sec: 5 }, NOW);
    onlineManager.setOnline(false);
    markQuran(QU.PAIR, NOW);
    await flushQuranUsage();
    expect(send).not.toHaveBeenCalled();
    onlineManager.setOnline(true);
    await flushQuranUsage();
    expect(send.mock.calls[0][0]).toMatchObject({ d: [[today(NOW), QU.PAIR, 0, 0, 0]], a: [] });
  });
});
