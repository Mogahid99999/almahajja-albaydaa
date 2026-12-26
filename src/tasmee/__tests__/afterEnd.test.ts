/** What is said once the passage is done. The sounds are a student's (production report 11, an-Naba 38–40, 2026-12-26). */
import { follow } from '../follow';

const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const ids = (s: string) => [...s].map((c) => N.indexOf(c));
const w = (...forms: string[]) => ({ forms: forms.map(ids) });

const END = [
  w('لaهu', 'لaه'), w('رaحمAنu', 'ءaرaحمAنu', 'رaحمAن'), w('وaقAلa', 'وaقAل'), w('صaوAبaں', 'صaوAبA'),
  w('ذAلiكa', 'ذAلiك'), w('ليaومu', 'ءaليaومu', 'ليaوم'), w('لحaقu', 'ءaلحaقu', 'لحaق'),
  w('يAلaيتaنI'), w('كuںتu', 'كuںت'), w('تuرAبaں', 'تuرAبA'),
];
const READ = 'لaهuرaحمAنuقAلaصaوAبA' + 'ذAلiكaليaومuلحaقu' + 'يAلaيتaنIكuںتuتuرAبA';
const NAZIAT = 'مiلAهiرaحمAنiرaحIم' + 'وaنAزiعAتiغaرقA' + 'وaنAشiطAتiنaشطA' + 'وaسAبiحAتiسaبحA';
const red = (r: ReturnType<typeof follow>) => r.marks.filter((m) => m === 'wrong' || m === 'skipped').length;

it('reading on into the next sura leaves the words already read as they were', () => {
  const alone = follow(END, ids(READ));
  expect(red(alone)).toBe(0);
  const r = follow(END, ids(READ + NAZIAT));
  expect(r.marks).toEqual(alone.marks);
  expect(r.span).toEqual(alone.span);
});

it('going back after the end to words of the passage still counts', () => {
  // He had said «صراطا» for «صوابا», went back and read it right.
  const bad = READ.replace('صaوAبA', 'صiرAطA');
  expect(follow(END, ids(bad)).marks[3]).toBe('wrong');
  expect(follow(END, ids(bad + 'وaقAلaصaوAبA')).marks[3]).toBe('ok');
  // Plainly the passage read again, with one word spoiled: his last reading is what is judged.
  expect(follow(END, ids(READ + 'لaهuرaحمAنuوaقAلaصiرAطAذAلiكaليaومuلحaقu')).marks[3]).toBe('wrong');
});

it('a word left out and read after the end is read; other speech in its place is not', () => {
  const left = READ.replace('صaوAبA', '');
  expect(follow(END, ids(left)).marks[3]).toBe('skipped');
  expect(follow(END, ids(left + 'وaقAلaصaوAبA')).marks[3]).toBe('ok');
  expect(follow(END, ids(left + 'وaنAشiطAتiنaشطA')).marks[3]).toBe('skipped');
});
