import { explainEdit, explainWord } from '../explain';

const names = ['ض', 'aa', 'ل', 'ii', 'ن', 'i', 'ص', 'س', 'a', 'u'];
const name = (id: number) => names[id];
const id = (n: string) => names.indexOf(n);

describe('explain', () => {
  it('a shortened madd (the owner’s «ٱلضَّآلِّينَ» with a short yā’)', () => {
    expect(explainEdit({ kind: 'sub', exp: id('ii'), got: id('i'), at: 3 }, name)).toBe('قصّرت مدّ الياء');
  });

  it('a short vowel lengthened', () => {
    expect(explainEdit({ kind: 'sub', exp: id('a'), got: id('aa'), at: 1 }, name)).toBe('مددت حرفًا حقّه القِصَر (الفتحة)');
  });

  it('one vowel in place of another', () => {
    expect(explainEdit({ kind: 'sub', exp: id('a'), got: id('u'), at: 1 }, name)).toBe('نطقت الضمة مكان الفتحة');
  });

  it('one letter in place of another', () => {
    expect(explainEdit({ kind: 'sub', exp: id('ص'), got: id('س'), at: 0 }, name)).toBe('نطقت «س» مكان «ص»');
  });

  it('a letter not heard', () => {
    expect(explainEdit({ kind: 'del', exp: id('ل'), at: 2 }, name)).toBe('لم تُظهر حرف «ل»');
  });

  it('the sentence for a word, always «يُرجَّح», never a ruling', () => {
    const s = explainWord('slip', [{ kind: 'sub', exp: id('ii'), got: id('i'), at: 3 }], name);
    expect(s).toBe('يُرجَّح أنك قصّرت مدّ الياء.');
  });

  it('a skipped word and a wholly different word', () => {
    expect(explainWord('skipped', [], name)).toBe('يُرجَّح أنك تركت هذه الكلمة.');
    const many = [
      { kind: 'sub' as const, exp: id('ض'), got: id('ص'), at: 0 },
      { kind: 'del' as const, exp: id('ل'), at: 2 },
      { kind: 'sub' as const, exp: id('ن'), got: id('س'), at: 4 },
    ];
    expect(explainWord('wrong', many, name)).toBe('يُرجَّح أنك قرأت كلمة أخرى مكان هذه الكلمة.');
  });

  it('nothing to say for a correct word', () => {
    expect(explainWord('ok', [], name)).toBeNull();
  });
});
