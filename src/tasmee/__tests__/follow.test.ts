import { follow, type FollowWord } from '../follow';

const one = (...units: number[][]): FollowWord[] => units.map((u) => ({ forms: [u] }));

// Three words: [1,2,3] [4,5] [6,7,8,9]
const words = one([1, 2, 3], [4, 5], [6, 7, 8, 9]);

describe('follow', () => {
  it('nothing heard: the first word is current, the rest hidden', () => {
    const r = follow(words, []);
    expect(r.current).toBe(0);
    expect(r.marks).toEqual(['current', 'pending', 'pending']);
  });

  it('follows a correct recitation into the middle of the passage', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6]);
    expect(r.current).toBe(2);
    expect(r.marks).toEqual(['ok', 'ok', 'current']);
  });

  it('a whole passage recited correctly: every word ok', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(r.current).toBe(3);
    expect(r.marks).toEqual(['ok', 'ok', 'ok']);
  });

  it('one changed unit is a slip, not a wrong word', () => {
    expect(follow(words, [1, 2, 30, 4, 5, 6, 7, 8, 9]).marks).toEqual(['slip', 'ok', 'ok']);
  });

  it('a word said differently is wrong', () => {
    expect(follow(words, [1, 2, 3, 40, 50, 6, 7, 8, 9]).marks).toEqual(['ok', 'wrong', 'ok']);
  });

  it('a word left out is skipped', () => {
    expect(follow(words, [1, 2, 3, 6, 7, 8, 9]).marks).toEqual(['ok', 'skipped', 'ok']);
  });

  it('what is said before the passage (استعاذة) costs nothing', () => {
    expect(follow(words, [20, 21, 22, 23, 24, 1, 2, 3, 4, 5]).marks).toEqual(['ok', 'ok', 'current']);
  });

  it('a stop or a start form is as good as the canonical reading', () => {
    // Word 0 read on = [1,2,3]; stopped on = [1,2] (final vowel dropped).
    // Word 1 read on = [4,5]; started on = [9,4,5] (hamzat al-wasl pronounced).
    const ws: FollowWord[] = [{ forms: [[1, 2, 3], [1, 2]] }, { forms: [[4, 5], [9, 4, 5]] }, { forms: [[6, 7]] }];
    const r = follow(ws, [1, 2, 9, 4, 5, 6, 7]);
    expect(r.marks).toEqual(['ok', 'ok', 'ok']);
    expect(r.form).toEqual([1, 1, 0]);
  });

  it('skipping whole ayat: the student is followed to where he went on (the owner’s Fatiha case)', () => {
    // Ten words of 4 units each; the student reads words 0–2, leaves out 3–7, reads 8–9.
    const ten = one(...Array.from({ length: 10 }, (_, w) => [w * 10 + 1, w * 10 + 2, w * 10 + 3, w * 10 + 4]));
    const said = [0, 1, 2, 8, 9].flatMap((w) => ten[w].forms[0]);
    const r = follow(ten, said);
    expect(r.current).toBe(10);
    expect(r.marks).toEqual(['ok', 'ok', 'ok', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped', 'ok', 'ok']);
  });

  it('a repeated word is matched to its earlier place, the gap after it (basmala / ayah 3)', () => {
    // A B C D | E F | C D | G : the student says A B C D G (leaves out E F C D).
    const w4 = (x: number) => [x, x + 100, x + 200, x + 300];
    const ws = one(w4(1), w4(2), w4(3), w4(4), w4(5), w4(6), w4(3), w4(4), w4(7), w4(8));
    const said = [1, 2, 3, 4, 7, 8].flatMap(w4);
    expect(follow(ws, said).marks).toEqual(['ok', 'ok', 'ok', 'ok', 'skipped', 'skipped', 'skipped', 'skipped', 'ok', 'ok']);
  });

  it('a repeated word or noise between words is extra, not a mistake in a word (owner take 1)', () => {
    // «… لِلَّهِ لِلَّهِ رَبِّ»: the student says word 1 twice.
    const r = follow(words, [1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9]);
    expect(r.marks).toEqual(['ok', 'ok', 'ok']);
    expect(r.extra).toBe(2);
  });

  it('two equal sounds at a junction heard as one are not a mistake («ٱلرَّحِيمْ مَٰلِكِ»)', () => {
    const ws = one([5, 6, 7], [7, 8, 9], [1, 2, 3]);
    expect(follow(ws, [5, 6, 7, 8, 9, 1, 2, 3]).marks).toEqual(['ok', 'ok', 'ok']);
  });

  it('jumps to the last ayah when only it is recited after a gap (owner take 3)', () => {
    // Words of 5 units; reads 0–3, leaves out 4–12, reads 13–14 (ولا الضالين).
    const w5 = (x: number) => [x, x + 100, x + 200, x + 300, x + 400];
    const ws = one(...Array.from({ length: 15 }, (_, k) => w5(k + 1)));
    const said = [0, 1, 2, 3, 13, 14].flatMap((k) => w5(k + 1));
    const r = follow(ws, said);
    expect(r.marks.slice(0, 4)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(r.marks.slice(4, 13).every((m) => m === 'skipped')).toBe(true);
    expect(r.marks.slice(13)).toEqual(['ok', 'ok']);
  });

  it('maxWord limits how far ahead the passage is aligned', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9], { maxWord: 1 });
    expect(r.current).toBeLessThanOrEqual(1);
  });
  it('a passage read twice: each word is judged on its last reading', () => {
    // The owner's voice tests: the ayah was read once correctly, then again with the mistake.
    const twice = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(twice.marks).toEqual(['ok', 'ok', 'ok']);
    expect(twice.current).toBe(3);
    expect(twice.extra).toBe(9);
    expect(twice.span[0][0]).toBe(9);

    const mistakeSecond = follow(words, [1, 2, 3, 4, 5, 6, 7, 8, 9, 1, 2, 30, 4, 5, 6, 7, 8, 9]);
    expect(mistakeSecond.marks).toEqual(['slip', 'ok', 'ok']);
    const correctedSecond = follow(words, [1, 2, 30, 4, 5, 6, 7, 8, 9, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(correctedSecond.marks).toEqual(['ok', 'ok', 'ok']);
  });

  it('going back a few words and reading on is not a mistake; nothing after is hidden', () => {
    const r = follow(words, [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(r.marks).toEqual(['ok', 'ok', 'ok']);
    expect(r.extra).toBe(5);
  });

  it('red needs foreign letters: wrong vowels alone are a slip, not a wrong word', () => {
    // «خَسر» for «خُسر», «رحلةُ» for «رحلةَ»: the word is the right one, a vowel differs.
    const ws = one([2, 33, 3, 4, 32], [5, 31, 6, 31]);
    expect(follow(ws, [2, 31, 3, 4, 31, 5, 31, 6, 31]).marks).toEqual(['slip', 'ok']);
    expect(follow(ws, [7, 33, 8, 9, 32, 5, 31, 6, 31]).marks).toEqual(['wrong', 'ok']);
  });
});
