/** The first download of the engine on a weak connection: the words of the errors are those of production reports 50–102 (2026-12-26). */
import { onlineManager } from '@tanstack/react-query';

import { isCut, OFFLINE_MS, throughCuts } from '../cuts';

const CUT = new Error('The model download stopped: layers.zfw.qle (network: Software caused connection abort). [download/network] — Call model() or prefetch() again when the network is back');
const NONE = new Error('The model is not on this device yet. [attest/network needs=model] — Connect once so the model can be downloaded');
const REFUSED = new Error("Quran Lab serves the model to this app's production installs only once the install is verified, and this one is not (lease_attestation_required). [lease/refused]");

beforeEach(() => { jest.useFakeTimers(); onlineManager.setOnline(true); });
afterEach(() => { jest.useRealTimers(); onlineManager.setOnline(true); });

it('tells a cut from a refusal and from any other failure', () => {
  expect(isCut(CUT)).toBe(true);
  expect(isCut(NONE)).toBe(true);
  expect(isCut(REFUSED)).toBe(false);
  expect(isCut(new Error('passage_mismatch'))).toBe(false);
});

it('waits for the connection, then goes on by itself', async () => {
  const ask = jest.fn().mockRejectedValueOnce(NONE).mockResolvedValueOnce('open');
  const told: boolean[] = [];
  onlineManager.setOnline(false);
  const got = throughCuts(ask, () => true, (on) => told.push(on));
  await jest.advanceTimersByTimeAsync(60_000);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(told).toEqual([true]);
  onlineManager.setOnline(true);
  await jest.advanceTimersByTimeAsync(1000);
  expect(await got).toBe('open');
  expect(ask).toHaveBeenCalledTimes(2);
  expect(told[told.length - 1]).toBe(false);
});

it('asks again after a moment when the phone thinks it is connected, and not for ever', async () => {
  const ask = jest.fn().mockRejectedValue(CUT);
  const got = throughCuts(ask, () => true, () => {}).catch((e) => e);
  await jest.advanceTimersByTimeAsync(40_000);
  expect(await got).toBe(CUT);
  expect(ask).toHaveBeenCalledTimes(5);
});

it('is given up when there is no connection for long', async () => {
  onlineManager.setOnline(false);
  const got = throughCuts(jest.fn().mockRejectedValue(NONE), () => true, () => {}).catch((e) => e);
  await jest.advanceTimersByTimeAsync(OFFLINE_MS + 1000);
  expect(await got).toBe(NONE);
});

it('stops at once when the student gave it up, and never asks again after a refusal', async () => {
  let there = true;
  const ask = jest.fn().mockRejectedValue(CUT);
  const got = throughCuts(ask, () => there, () => {}).catch((e) => e);
  await jest.advanceTimersByTimeAsync(600);
  there = false;
  await jest.advanceTimersByTimeAsync(600);
  expect(await got).toBe(CUT);
  expect(ask).toHaveBeenCalledTimes(1);
  const no = jest.fn().mockRejectedValue(REFUSED);
  await expect(throughCuts(no, () => true, () => {})).rejects.toBe(REFUSED);
  expect(no).toHaveBeenCalledTimes(1);
});
