import fs from 'node:fs';

import { suraStart } from '../../engine/quran';
import { back, clearChoice, hint, isDeep, newPick, openAyah, openHizb, openJuz, openPassage, openSura, picked, search, searchInSura, setCount, setEnd, setPageFrom, swapEnds, tapAyah, tapRub, acrossSuras, setBy, typeNumber, setTab, wholeSura } from '../picker';
import { hizbSeg, juzSeg, passage, passages, rubSeg } from '../words';

const text = fs.readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split('\n').slice(0, 6236);
const KAHF = suraStart(17);

test('ayat by touch: start, then end; an end before the start becomes the start', () => {
  let p = openSura(newPick('review', null), 17, []);
  expect(p.part).toBe(false);
  expect(picked(p)).toEqual({ L: [[KAHF, KAHF + 109]] });
  p = tapAyah({ ...p, part: true }, 10);
  expect(hint(p)).toContain('المس الآن آية النهاية');
  p = tapAyah(p, 4);
  expect(p.msg).toContain('قبل البداية، فصارت هي البداية');
  p = tapAyah(p, 18);
  expect(picked(p)).toEqual({ L: [[KAHF + 3, KAHF + 17]] });
  p = tapAyah(setEnd(p, 'f'), 10);
  expect(picked(p)).toEqual({ L: [[KAHF + 9, KAHF + 17]] });
  expect(picked(wholeSura(p))).toEqual({ L: [[KAHF, KAHF + 109]] });
});

test('a long sura to memorize opens on its first ayat not memorized yet', () => {
  const p = openSura(newPick('new', null), 17, [[KAHF, KAHF + 9]]);
  expect([p.part, p.f, p.t]).toEqual([true, 11, 15]);
  expect(picked(setCount({ ...p, f: 105, t: 110 }, 20))).toEqual({ L: [[KAHF + 90, KAHF + 109]] });
});

test('numbers: Arabic digits, out of the sura, reversed', () => {
  let p = setBy({ ...openSura(newPick('review', null), 17, []), part: true }, 'num');
  p = typeNumber(typeNumber(p, 'nf', '١٠'), 'nl', '١٨');
  expect(picked(p)).toEqual({ L: [[KAHF + 9, KAHF + 17]] });
  expect(picked(typeNumber(p, 'nl', '١١١')).bad).toContain('١١٠');
  expect(picked(typeNumber(p, 'nl', 'س')).L).toBeUndefined();
  const r = typeNumber(p, 'nl', '٣');
  expect(picked(r)).toMatchObject({ swap: true });
  expect(picked(swapEnds(r))).toEqual({ L: [[KAHF + 2, KAHF + 9]] });
});

test('juz, hizb, quarters together or apart', () => {
  expect(picked(openJuz(newPick('review', null), 5))).toEqual({ L: [juzSeg(5)] });
  expect(picked(openJuz(newPick('new', null), 5))).toEqual({});
  const h = openHizb(newPick('review', null), 10);
  expect(picked(h)).toEqual({ L: [hizbSeg(10)] });
  const apart = tapRub(tapRub(openJuz(newPick('new', null), 1), 0), 3);
  expect(picked(apart)).toEqual({ L: [rubSeg(0), rubSeg(3)] });
  expect(passages([rubSeg(0), rubSeg(3)])).toContain('وموضع آخر');
});

test('pages and passages across suras', () => {
  const p = setTab(newPick('review', [0, 6]), 'page');
  expect(setPageFrom(p, 50)).toMatchObject({ p1: 50, p2: 50 });
  expect(picked({ ...p, p1: 5, p2: 3 })).toMatchObject({ swap: true });
  const x = acrossSuras(openSura(newPick('review', null), 92, []));
  expect(passage(...picked(x).L![0])).toBe('من الضحى إلى الشرح');
});

test('a passage opens where it belongs', () => {
  expect(openPassage(newPick('re', null), KAHF, KAHF + 109)).toMatchObject({ m: 'sura', part: false });
  expect(openPassage(newPick('re', null), ...juzSeg(6))).toMatchObject({ m: 'juz', all: true });
  expect(openPassage(newPick('re', null), KAHF, KAHF + 120)).toMatchObject({ m: 'cust' });
});

test('back goes one step, and out only from the list', () => {
  const p = openSura(newPick('review', null), 17, []);
  expect(isDeep(p)).toBe(true);
  const up = back(p)!;
  expect(isDeep(up)).toBe(false);
  expect(back({ ...up, q: 'كهف' })).toMatchObject({ q: '' });
  expect(back(up)).toBeNull();
  expect(clearChoice(p).s).toBe(-1);
});

test('one box finds suras, numbers and words of the text', () => {
  expect(search(text, 'الجزء ٥', 'review')).toEqual({ t: 'juz', n: 5 });
  expect(search(text, 'جزء ٣١', 'review')).toMatchObject({ t: 'none' });
  expect(search(text, 'الكهف ١٠', 'review')).toEqual({ t: 'ayah', g: KAHF + 9 });
  expect(search(text, 'الكهف ٢٠٠', 'review')).toEqual({ t: 'tooFew', sura: 17 });
  const r = search(text, 'الحمد لله رب', 'review');
  expect(r.t === 'list' && r.ayat[0].g).toBe(1);
  expect(searchInSura(text, '١٠', 17).hits[0].g).toBe(KAHF + 9);
  expect(openAyah(newPick('note', null), KAHF, [])).toMatchObject({ f: 1, t: 1, msg: 'اخترت الآية ١.' });
});
