/** The استعاذة and the basmala around a recitation are no part of it (the owner, 2026-12-25). */
import { Opening } from '../opening';

const N = 'ءبتثجحخدذرزسشصضطظعغفقكلمنهوي';
const V: Record<string, number> = { a: 31, i: 32, u: 33, A: 34, I: 35, U: 36 };
const u = (s: string) => [...s.replace(/[ |]/g, '')].map((c) => V[c] ?? N.indexOf(c) + 2);
/** «|» is a pause of a second. */
const said = (s: string) => {
  let t = 0;
  const out: { id: number; firstMs: number; lastMs: number }[] = [];
  for (const c of s.replace(/ /g, '')) {
    if (c === '|') { t += 1000; continue; }
    out.push({ id: u(c)[0], firstMs: t, lastMs: t });
    t += 80;
  }
  return out;
};
const AYAH = 'قaدءaفلaحaلمuءمiنUن';
const PASSAGE = [u('قaد'), u('ءaفلaحa'), u('لمuءمiنUن')].map((f) => ({ forms: [f] }));
/** Fed as the phone feeds it, four sounds at a time; whatever was given once must stay given. */
function left(text: string, words = PASSAGE): number[] {
  const all = said(text);
  const o = new Opening(words);
  let before: number[] = [];
  for (let n = 4; n < all.length + 4; n += 4) {
    const h = all.slice(0, n);
    const now = o.pass(h, h[h.length - 1].lastMs + 400).map((t) => t.id);
    expect(now.slice(0, before.length)).toEqual(before);
    before = now;
  }
  return o.pass(all, all[all.length - 1].lastMs + 400, true).map((t) => t.id);
}
const BASMALA = 'بiسمiلAهiرaحمAنiرaحIم';

describe('the forms of the استعاذة', () => {
  it.each([
    ['أعوذ بالله من الشيطان الرجيم', 'ءaعUذuبiلAهiمiنaشaيطAنiرaجIم'],
    ['أعوذ بالله السميع العليم من الشيطان الرجيم', 'ءaعUذuبiلAهiسaمIعiلعaلIمiمiنaشaيطAنiرaجIم'],
    ['أعوذ بالله العظيم من الشيطان الرجيم', 'ءaعUذuبiلAهiلعaظIمiمiنaشaيطAنiرaجIم'],
    ['… إنه هو السميع العليم', 'ءaعUذuبiلAهiمiنaشaيطAنiرaجIمiءiنaهUهuوaسaمIعuلعaلIم'],
    ['… من همزه ونفخه ونفثه', 'ءaعUذuبiلAهiسaمIعiلعaلIمiمiنaشaيطAنiرaجIمiمiنهaمزiهIوaنaفخiهIوaنaفثiه'],
    ['أعوذ بالله السميع العليم, and no more (the owner)', 'ءaعUذuبiلAهiسaمiعiلعaلIم'],
    ['أستعيذ بالله', 'ءaستaعIذuبiلAهiمiنaشaيطAنiرaجIم'],
    ['a breath in its middle', 'ءaعUذuبiلAهi||مiنaشaيطAنiرaجIم'],
    ['its first letters not heard (report 35)', 'ذuمiلAهiمiنaشaيطAنiرaجI|م'],
    ['its first sounds not heard', 'uعUذuبiلAهiسaمiيaنعaلIمiمiنaشaيطAنiرaجIم'],
  ])('%s: only the ayah is left', (_, t) => {
    const rest = left(`${t}|${AYAH}`);
    expect(rest.slice(-u(AYAH).length)).toEqual(u(AYAH));
    expect(rest.length - u(AYAH).length).toBeLessThanOrEqual(1);
  });

  it('with the basmala after it, and joined to the ayah without a pause', () => {
    expect(left(`ءaعUذuبiلAهiمiنaشaيطAنiرaجIم${BASMALA}${AYAH}`)).toEqual(u(AYAH));
  });

  it('in the middle, after a pause', () => {
    expect(left(`قaدءaفلaحa|ءaعUذuبiلAهiمiنaشaيطAنiرaجIم|لمuءمiنUن`)).toEqual(u(AYAH));
  });
});

describe('what is recited stays', () => {
  it('the basmala of al-Fatihah is an ayah', () => {
    expect(left(`ءaعUذuبiلAهiمiنaشaيطAنiرaجIم|${BASMALA}`, [{ forms: [u('بiسمi')] }])).toEqual(u(BASMALA));
  });

  it('«قل أعوذ برب الفلق», also with a pause after «قل»', () => {
    const w = [{ forms: [u('قuل')] }, { forms: [u('ءaعUذu')] }];
    for (const t of ['قuلءaعUذuبiرaبiلفaلaق', 'قuل|ءaعUذuبiرaبiلفaلaق|']) expect(left(t, w)).toEqual(u(t));
  });

  it('«أعوذ بالله أن أكون من الجاهلين» (2:67), also stopped on after «بالله»', () => {
    const w = [{ forms: [u('ءaعUذu')] }];
    for (const t of ['ءaعUذuبiلAهiءaنءaكUنaمiنaلجAهiلIن', 'ءaعUذuبiلAه||ءaنءaكUنaمiنaلجAهiلIن']) expect(left(t, w)).toEqual(u(t));
  });
});
