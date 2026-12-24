/** A finished take in the student's own words. */
import { suraStart } from '@/hifz/engine/quran';

import { hifzAyat, notesLine, summarize } from '../results';
import type { TakeResult, TakeWord } from '../useListen';

jest.mock('../../../modules/quranlab-tasmee', () => ({ quranLabTasmee: null }));

/** Quraysh: 4 ayat, 17 words (3 + 3 + 4 + 7). */
const Q = suraStart(105);
const AYAT = [3, 3, 4, 7];
const TOKENS = Array.from({ length: 40 }, (_, i) => ({ 31: 'a', 32: 'i', 33: 'u' } as Record<number, string>)[i] ?? 'ب');
function take(over: Record<number, Partial<TakeWord>> = {}, x: Partial<TakeResult> = {}): TakeResult {
  const words: TakeWord[] = AYAT.flatMap((n, i) => Array.from({ length: n }, (_, w) => ({ g: Q + i, w, text: `كلمة${i + 1}.${w + 1}`, mark: 'ok' as const, edits: [], tajweed: [] })));
  for (const [k, v] of Object.entries(over)) Object.assign(words[+k], v);
  return { a: Q, b: Q + 3, words, slips: [], peeked: [], read: words.length, startMs: words.map(() => 0), tokens: TOKENS, seconds: 30, ...x };
}

it('a clean full take says well done', () => {
  const s = summarize(take());
  expect(s.title).toBe('أحسنت، أتممت التسميع');
  expect(s.lead).toBe('قرأت صفحة واحدة من حفظك.');
  expect(s.clean).toBe(true);
  expect(s.groups).toEqual([]);
  expect(notesLine(s)).toBe('ملاحظات التسميع: لم يظهر خطأ');
});

it('stopping early names where the student stopped and counts read words only', () => {
  const marks = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [10 + i, { mark: 'pending' as const }]));
  const s = summarize(take(marks, { read: 10 }));
  expect(s.title).toBe('توقفت عند سورة قريش، الآية ٣');
  expect(s.lead).toBe('قرأت ١٠ كلمات من ١٧.');
  expect(s.items).toEqual([]);
});

it("groups mistakes in the student's words", () => {
  const s = summarize(take({
    4: { mark: 'skipped' },
    7: { mark: 'slip', edits: [{ kind: 'sub', exp: 31, got: 33, at: 2 }] },
    12: { mark: 'tajweed', tajweed: [{ kind: 'madd', cls: 'FIXED2', count: 4, accepted: [2] }] },
  }));
  expect(s.title).toBe('أتممت التسميع');
  expect(s.groups.map((g) => g.title)).toEqual(['أخطاء في الحفظ (١)', 'يُرجَّح خطأ في النطق (١)', 'يُرجَّح خطأ في المد (١)']);
  expect(s.groups[0].items[0]).toMatchObject({ reason: 'تركتها', place: 'سورة قريش، الآية ٢', word: 'كلمة2.2' });
  expect(s.groups[1].items[0].reason).toMatch(/^يُرجَّح/);
  expect(s.groups[2].items[0].reason).toMatch(/^يُرجَّح/);
  expect(notesLine(s)).toBe('ملاحظات التسميع: ١ في الحفظ، ١ في النطق، ١ في المد');
});

it('names each kind of memorization mistake', () => {
  const s = summarize(take({ 1: { mark: 'wrong' } }, { slips: [1, 5, 8], peeked: [8] }));
  expect(s.groups[0].items.map((i) => i.reason)).toEqual(['قرأت كلمة أخرى مكانها', 'تعثّرت فيها ثم صحّحتها', 'كشفتها']);
  expect(hifzAyat(s)).toEqual([Q, Q + 1, Q + 2]);
});

it('an ayah revealed whole is one note', () => {
  const s = summarize(take({}, { slips: [6, 7, 8, 9], peeked: [6, 7, 8, 9] }));
  expect(s.groups[0].items).toHaveLength(1);
  expect(s.groups[0].items[0]).toMatchObject({ k: 6, ks: [6, 7, 8, 9], reason: 'كشفت ٤ كلمات من هنا' });
});

it('counts pages with Arabic agreement', () => {
  expect(summarize(take()).lead).toBe('قرأت صفحة واحدة من حفظك.');
  // al-Baqarah from its first ayah: pages 2, 3, …
  const B = suraStart(1);
  const upTo = (b: number) => summarize(take({}, { a: B, b })).lead;
  expect(upTo(B + 6)).toBe('قرأت صفحتين من حفظك.');
  expect(upTo(B + 20)).toBe('قرأت ٣ صفحات من حفظك.');
  expect(upTo(B + 76)).toMatch(/^قرأت ١١ صفحة من حفظك\.$/);
});

it('no English leaks into the summary', () => {
  const s = summarize(take({ 4: { mark: 'skipped' }, 7: { mark: 'slip', edits: [{ kind: 'del', exp: 5, at: 1 }] } }, { slips: [2], peeked: [] }));
  for (const str of [s.title, s.lead, notesLine(s), ...s.groups.map((g) => g.title), ...s.items.flatMap((i) => [i.reason, i.place])]) expect(str).toMatch(/^[^A-Za-z]*$/);
});
