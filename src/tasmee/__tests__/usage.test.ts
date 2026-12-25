/** How much the smart تسميع is used: numbers only, nothing lost offline, nothing counted twice. */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { sendTasmeeTouch } from '@/api/tasmeeAi';
import { today } from '@/quran/usage';

import { flushTasmeeUsage, noteTasmee, resetTasmeeUsage } from '../usage';

jest.mock('@/api/tasmeeAi', () => ({ sendTasmeeTouch: jest.fn() }));
const send = sendTasmeeTouch as jest.Mock;
const NOW = new Date('2026-12-25T10:00:00');
beforeEach(async () => {
  resetTasmeeUsage();
  await AsyncStorage.clear();
  send.mockReset().mockResolvedValue(undefined);
});

it('sends numbers of the day and nothing else', async () => {
  await noteTasmee({ takes: 1, ayat: 7, words: 29, sec: 41.6, stops: 2 }, NOW);
  expect(send).toHaveBeenCalledTimes(1);
  const p = send.mock.calls[0][0];
  expect(Object.keys(p).sort()).toEqual(['d', 'id']);
  expect(p.d).toEqual([[today(NOW), 1, 7, 29, 42, 2, 0]]);
  await flushTasmeeUsage();
  expect(send).toHaveBeenCalledTimes(1);
});

it('a batch that may have arrived goes again with the same id, also after a restart; what came after it goes apart', async () => {
  send.mockRejectedValue(new Error('timeout'));
  await noteTasmee({ takes: 1, ayat: 1 }, NOW);
  const id = send.mock.calls[0][0].id;
  await noteTasmee({ takes: 1, ayat: 5 }, NOW);
  resetTasmeeUsage();
  send.mockReset().mockResolvedValue(undefined);
  await flushTasmeeUsage();
  expect(send.mock.calls.map(([p]) => [p.id === id, p.d[0].slice(1, 3)])).toEqual([[true, [1, 1]], [false, [1, 5]]]);
});
