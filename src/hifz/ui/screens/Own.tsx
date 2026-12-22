/** «أضف ما تحفظه»: several ranges in one go, recorded as memorized before. */
import { useMemo, useState } from 'react';

import { keptOf } from '../../engine/plan';
import { minus, size, type Segs } from '../../engine/segs';
import { multiCount, multiSegs, noMulti, type Multi as Choice } from '../../model/picker';
import { hasWard } from '../../model/wird';
import { nAyat } from '../../model/words';
import { say, useHifz } from '../../store';
import { home, leave, to } from '../go';
import { Btn, Fold, Head, Mut, P, Page, Seg, useBack, useFolds } from '../kit';
import { Multi, toggleAll, Tray } from '../Multi';
import { addPrior } from '../ward';

export const STRENGTHS = [[1, 'يحتاج مراجعة'], [2, 'متوسط'], [3, 'ثابت']] as const;
let left: { o: Choice; self: 1 | 2 | 3 } | null = null;

export default function Own() {
  const [was] = useState(() => {
    const x = left;
    left = null;
    return x;
  });
  const { st, day, prefs } = useHifz();
  const [o, setO] = useState<Choice>(was?.o ?? noMulti());
  const [self, setSelf] = useState<1 | 2 | 3>(was?.self ?? 2);
  const folds = useFolds();
  const K = useMemo<Segs>(() => keptOf(st), [st]);
  const M = multiSegs(o);
  const n = size(minus(M, K));
  const twice = size(M) - n;
  const whole = o.j.length === 30;
  const back = () => {
    leave();
    if (multiCount(o)) say('لم يُضف شيء إلى محفوظك', 'ارجع إليه', () => { left = { o, self }; to('own'); });
  };
  useBack(back);
  const save = () => {
    const offer = !hasWard(st, day) && !prefs.noOffer;
    void addPrior(M, self, `أُضيفت ${nAyat(n)} إلى محفوظك`).then(() => (offer ? home() : leave()), () => {});
  };
  return (
    <Page
      head={<Head title="أضف ما تحفظه" onBack={back} />}
      foot={
        <>
          <Tray o={o} onChange={setO} />
          {twice && n ? <Mut>{`منها ${nAyat(twice)} مسجّلة من قبل، ولا تُعدّ مرتين.`}</Mut> : null}
          <Btn big off={!n} t={n ? `أضف ${nAyat(n)} إلى محفوظي` : multiCount(o) ? 'كل ما اخترته مسجّل من قبل' : 'اختر ما تحفظه'} onPress={save} />
        </>
      }
    >
      <Btn soft t={whole ? 'إلغاء «القرآن كاملًا»' : 'أحفظ القرآن كاملًا'} onPress={() => setO(toggleAll(o))} />
      <P>أو المس كل ما تحفظه، ولو كان متفرقًا:</P>
      <Multi o={o} onChange={setO} kept={K} />
      <Fold t="كيف تجد حفظه؟" d={STRENGTHS[self - 1][1]} {...folds.is('self')}>{() => <Seg L={STRENGTHS} v={self} onPick={setSelf} />}</Fold>
    </Page>
  );
}
