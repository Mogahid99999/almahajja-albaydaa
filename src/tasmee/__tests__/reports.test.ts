/** Notes that were the app's fault, from students' reports of 2026-12-26, beside the same mistakes really made. */
import { follow } from '../follow';
import { mergeVerdict, planSegments, type JudgeWord } from '../judge';

const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const id = (c: string) => N.indexOf(c);
const ids = (s: string) => [...s].map(id);
const w = (...forms: string[]): JudgeWord => ({ forms: forms.map(ids), ayah: 0, madd: [], wasl: forms.map((_, i) => i === 0) });
/** «|» is 1.2 s of silence. The readout flags unit `at` of word `k` as `got`. */
function told(words: JudgeWord[], said: string, k: number, at: number, cls: string, got: string) {
  let t = 0;
  const times: { firstMs: number; lastMs: number }[] = [];
  const heard: number[] = [];
  for (const c of said) {
    if (c === '|') { t += 1200; continue; }
    heard.push(id(c));
    times.push({ firstMs: t, lastMs: t });
    t += 120;
  }
  const r = follow(words, heard);
  const plan = planSegments(words, r, times);
  const segments = plan.at.map((a) => ({
    sites: a.flatMap(([x, i], pos) => (x === k && i === at ? [{ pos, exp: words[k].forms[plan.form[k]][i], flag: { cls, kind: 'sub', fused: 9, margin: 8, got: id(got) } }] : [])),
    tajweed: {},
  }));
  return mergeVerdict(words, r, plan, { wordTaus: {}, segments } as never, { experimental: false, heard, times }).marks[k];
}

const KANU = [w('ءiنaهuم'), w('كAنU'), w('لA'), w('يaرجUنa', 'يaرجUن')];
it('«كانوا» heard whole is no note; «كانَ» said in its place is', () => {
  expect(told(KANU, 'ءiنaهuمكAنUلAيaرجUن', 1, 3, 'vowel_sub', 'a')).toBe('ok');
  expect(told(KANU, 'ءiنaهuمكAنaلAيaرجUن', 1, 3, 'vowel_sub', 'a')).toBe('slip');
});

const ALAM = [w('سaيaعلaمUنa', 'سaيaعلaمUن'), w('ءaلaم'), w('نaجعaل')];
it('the last sound of the word before, across a silence, is not the first letter of the next', () => {
  expect(told(ALAM, 'سaيaعلaمUنن|aلaمنaجعaل', 1, 0, 'cons_sub', 'ن')).toBe('ok');
  expect(told(ALAM, 'سaيaعلaمUن|نaلaمنaجعaل', 1, 0, 'cons_sub', 'ن')).toBe('slip');
});
