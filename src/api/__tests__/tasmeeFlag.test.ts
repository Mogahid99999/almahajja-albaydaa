/** The remote switch of the smart تسميع: off only when the row says so. */
const mockIn = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ in: (...a: unknown[]) => mockIn(...a) }) }) } }));
jest.mock('@/config', () => ({ USE_MOCK: false }));

import { getTasmeeAiEnabled } from '@/api/appContent';

beforeEach(() => mockIn.mockReset());

test('the flag is off only for the string false', async () => {
  mockIn.mockResolvedValue({ data: [{ key: 'tasmee_ai', value: 'false' }], error: null });
  expect(await getTasmeeAiEnabled()).toBe(false);
  mockIn.mockResolvedValue({ data: [{ key: 'tasmee_ai', value: 'true' }], error: null });
  expect(await getTasmeeAiEnabled()).toBe(true);
  mockIn.mockResolvedValue({ data: [], error: null });
  expect(await getTasmeeAiEnabled()).toBe(true);
});

test('a failed read never turns the feature off', async () => {
  mockIn.mockResolvedValue({ data: null, error: { message: '503' } });
  expect(await getTasmeeAiEnabled()).toBe(true);
  mockIn.mockRejectedValue(new Error('offline'));
  expect(await getTasmeeAiEnabled()).toBe(true);
});
