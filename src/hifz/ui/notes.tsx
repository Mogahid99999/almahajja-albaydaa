/** What the student writes on an ayah, and where they stumbled. */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Txt } from '@/components/ui';
import { useQuranText } from '@/mushaf/text';

import { PAIRS, pairName } from '../data/similar';
import { pairKey } from '../engine/similar';
import { ayahName } from '../model/words';
import { act, actWithUndo, noteOf, say, setDoc, stumbled, useHifz, type Note } from '../store';
import { Opening } from './ayah';
import { to } from './go';
import { Btn, C, Chips, Field, Ic, Li, Link, Mut, Sheet } from './kit';

export const NOTE_TYPES = ['كلمة أخطئ فيها', 'موضع أنساه', 'حركة أو تشكيل', 'يعينني على الحفظ'] as const;
export const noteText = (n: Note): string => [n.t, n.n].filter(Boolean).join(': ');

export const NoteLine = ({ note }: { note: Note }) => (
  <View style={{ flexDirection: 'row', gap: 8, backgroundColor: C.hint, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 11 }}>
    <Ic name="edit-3" size={16} color={C.hintInk} />
    <Txt size={14.5} color={C.hintInk} style={{ flex: 1, lineHeight: 24 }}>{noteText(note)}</Txt>
  </View>
);
export function toggleStumble(g: number, quiet = false): void {
  const { docs, day } = useHifz.getState();
  const on = stumbled(docs, g);
  const c = setDoc('stumble', String(g), on ? null : { d: day });
  void (quiet ? act(c) : actWithUndo(c, on ? 'أُزيلت علامة التعثر' : 'عُلّمت موضع تعثر')).catch(() => {});
}

/** `hideText`: while reciting from memory the ayah is not shown. */
export function NoteSheet({ g, onClose, hideText }: { g: number | null; onClose: () => void; hideText?: boolean }) {
  const { docs, day } = useHifz();
  const { text } = useQuranText();
  const [t, setT] = useState('');
  const [n, setN] = useState('');
  const was = g === null ? null : noteOf(docs, g);
  useEffect(() => {
    if (g === null) return;
    const x = noteOf(useHifz.getState().docs, g);
    setT(x?.t ?? '');
    setN(x?.n ?? '');
  }, [g]);
  const write = (body: Note | null, said: string) => {
    onClose();
    void actWithUndo(setDoc('note', String(g), body), said).catch(() => {});
  };
  const save = () => {
    if (g === null) return;
    const x = n.trim();
    if (x || t) return write({ t, n: x, d: day }, `حُفظت الملاحظة على ${ayahName(g)}`);
    if (was) return write(null, 'حُذفت الملاحظة');
    say('اكتب ملاحظة، أو اختر نوعها');
  };
  return (
    <Sheet open={g !== null} onClose={onClose} title="ملاحظة على آية" foot={<><Btn big t="حفظ الملاحظة" onPress={save} />{was ? <Link bad t="حذف الملاحظة" onPress={() => write(null, 'حُذفت الملاحظة')} /> : null}</>}>
      {g === null ? null : (
        <>
          <Mut>{ayahName(g)}</Mut>
          {hideText ? null : <Opening text={text} g={g} n={5} quiet={false} />}
          <Field label="ملاحظتك" placeholder="اكتبها بعبارتك" v={n} onChange={setN} lines={2} />
          <Chips L={NOTE_TYPES.map((x) => [x, x] as const)} on={(x) => x === t} onPick={(x) => setT(x === t ? '' : x)} />
        </>
      )}
    </Sheet>
  );
}
/** What can be done with an ayah whose number was touched. */
export function AyahSheet({ g, onClose, onNote, testing }: { g: number | null; onClose: () => void; onNote: (g: number) => void; testing: boolean }) {
  const { docs } = useHifz();
  if (g === null) return <Sheet open={false} onClose={onClose} title="" />;
  const note = noteOf(docs, g);
  return (
    <Sheet open onClose={onClose} title={ayahName(g)}>
      {note ? <NoteLine note={note} /> : null}
      <Btn big icon="edit-3" t={note ? 'عدّل الملاحظة' : 'أضف ملاحظة'} onPress={() => { onClose(); onNote(g); }} />
      <Btn soft icon="flag" t={stumbled(docs, g) ? 'أزل علامة التعثر' : 'علّمها موضع تعثر'} onPress={() => { onClose(); toggleStumble(g); }} />
      {testing ? null : PAIRS.filter((p) => p.includes(g)).map((p) => <Li key={pairKey(p)} icon="copy" t="لها متشابهة" d={pairName(p)} onPress={() => { onClose(); to('pair', { k: pairKey(p) }); }} />)}
    </Sheet>
  );
}
