/** Who keeps Quran Lab's sharing sheet, the order of the calls, and page words against reference words. */
const mockCalls: string[] = [];
const mockOffered = { now: true };
const mockRef = jest.fn();
jest.mock('../../../modules/quranlab-tasmee', () => ({
  quranLabTasmee: {
    isSupported: () => true,
    sharingOff: async () => { mockCalls.push('sharingOff'); return mockOffered.now; },
    prepare: async () => { mockCalls.push('prepare'); mockOffered.now = true; return { blank: 0, wordBar: 1, tokens: [] }; },
    reference: (s: number, a: number) => mockRef(s, a),
  },
}));
jest.mock('@/mushaf/text', () => {
  const text = jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
  return { loadQuranText: async () => text };
});
jest.mock('@/lib/queryClient', () => ({ queryClient: { getQueryData: () => null } }));

import { ayahWords, engineReady, loadPassage, resetEngine, sharingAllowed } from '../engine';

const word = (units: number[]) => ({ index: 0, offset: 0, units, geminate: [], qalqalah: [], qalqalahSite: [], ghunna: [], tafkheem: [], madd: [], stoppableAfter: true, forms: [] });

beforeEach(() => {
  mockCalls.length = 0;
  mockOffered.now = true;
  mockRef.mockReset();
  resetEngine();
});

it('sharing stays on only for signed-in men', () => {
  expect(sharingAllowed({ isGuest: false, gender: 'male' })).toBe(true);
  expect(sharingAllowed({ isGuest: false, gender: 'female' })).toBe(false);
  expect(sharingAllowed({ isGuest: true, gender: 'male' })).toBe(false);
  expect(sharingAllowed({ isGuest: false, gender: null })).toBe(false);
  expect(sharingAllowed({ gender: 'male' })).toBe(false);
  expect(sharingAllowed(null)).toBe(false);
  expect(sharingAllowed(undefined)).toBe(false);
});

it('turns sharing off before the model is prepared for a woman', async () => {
  await engineReady({ isGuest: false, gender: 'female' });
  expect(mockCalls).toEqual(['sharingOff', 'prepare']);
});

it('turns sharing off again once the model is open, when the SDK did not offer it before', async () => {
  mockOffered.now = false;
  await engineReady({ isGuest: true, gender: null });
  expect(mockCalls).toEqual(['sharingOff', 'prepare', 'sharingOff']);
});

it('never touches sharing for a signed-in man', async () => {
  await engineReady({ isGuest: false, gender: 'male' });
  expect(mockCalls).toEqual(['prepare']);
});

it('loadPassage keys words by ayah and position', async () => {
  await engineReady({ isGuest: false, gender: 'male' });
  mockRef.mockResolvedValue([word([5, 0, 6]), word([7]), word([8]), word([9])]);
  const ws = await loadPassage(0, 0);
  expect(mockRef).toHaveBeenCalledWith(1, 1);
  expect(ws.map((w) => [w.g, w.w])).toEqual([[0, 0], [0, 1], [0, 2], [0, 3]]);
  // the ids that are not sounds are dropped
  expect(ws[0].forms[0]).toEqual([5, 6]);
  expect(ws.every((w) => w.ayah === 0)).toBe(true);
});

it('the ayah words are asked for again when their first download fails, then the failure is told', async () => {
  jest.useFakeTimers();
  try {
    await engineReady({ isGuest: false, gender: 'male' });
    const four = [word([5]), word([7]), word([8]), word([9])];
    mockRef.mockRejectedValueOnce(new Error('The reference data is not on this device.')).mockResolvedValueOnce(four);
    const got = loadPassage(0, 0);
    await jest.advanceTimersByTimeAsync(1000);
    expect(await got).toHaveLength(4);
    mockRef.mockReset();
    mockRef.mockRejectedValue(new Error('offline'));
    const lost = expect(loadPassage(1, 1)).rejects.toThrow('offline');
    await jest.advanceTimersByTimeAsync(5000);
    await lost;
    expect(mockRef).toHaveBeenCalledTimes(3);
  } finally {
    jest.useRealTimers();
  }
});

it('a page mark that is not recited is shown with the word after it', () => {
  const ws = ayahWords(32, ['۞', 'إِنَّ', 'ٱللَّهَ'], [word([1]), word([2])]);
  expect(ws.map((w) => [w.w, w.text])).toEqual([[1, 'إِنَّ'], [2, 'ٱللَّهَ']]);
  expect(ws[0].also).toEqual([[32, 0]]);
  expect(ws[1].also).toBeUndefined();
});

it('the opening letters are one word on the page and several in the reference', () => {
  const ws = ayahWords(7, ['الٓمٓ'], [word([1]), word([2]), word([3])]);
  expect(ws.map((w) => [w.g, w.w])).toEqual([[7, 0], [7, 0], [7, 0]]);
  const two = ayahWords(9, ['الٓرۚ', 'تِلۡكَ'], [word([1]), word([2]), word([3]), word([4])]);
  expect(two.map((w) => w.w)).toEqual([0, 0, 0, 1]);
});

it('refuses a passage whose page has more words than the reference', () => {
  expect(() => ayahWords(1, ['قُلۡ', 'هُوَ'], [word([1])])).toThrow('passage_mismatch');
});

it('a phone refused once is told the same at its second try, not that the engine was asked before', async () => {
  const ql = jest.requireMock('../../../modules/quranlab-tasmee').quranLabTasmee;
  const first = new Error('… (lease_attestation_required). [lease/refused]');
  const spy = jest.spyOn(ql, 'prepare').mockRejectedValueOnce(first).mockRejectedValueOnce(new Error('This process already has a TajweedClient. — Keep the first client'));
  const man = { isGuest: false, gender: 'male' };
  await expect(engineReady(man)).rejects.toBe(first);
  await expect(engineReady(man)).rejects.toBe(first);
  spy.mockRestore();
});
