/** One note explained: what the model likely heard, the student's own voice at that word, and the reciter. */
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { AI_NOTE } from '@/tasmee/explain';
import { kindTitle, type Item } from '@/tasmee/results';

import { stopListening, useListening } from '../../recite/listen';
import { giveWay, hearAyah, stopNear } from '../../recite/once';
import { exists } from '../../recording/files';
import { Btn, Link, Mut, P, Sheet, Two } from '../kit';
import { inkOf, quranWord, softOf } from './kind';

export const NO_RECITER = 'تعذّر تشغيل تلاوة القارئ الآن. تحقق من اتصالك ثم حاول.';

const stop = () => {
  stopNear();
  stopListening();
};
/** The ayah of the note from the reciter, once: from a little before the word when it is not near the ayah's beginning. */
function Reciter({ g, from }: { g: number; from: number }) {
  const st = useListening((l) => (l.a <= g && g <= l.b ? l.state : 'off'));
  if (st === 'on' || st === 'wait') return <Btn soft icon="square" t={st === 'wait' ? 'جارٍ التجهيز…' : 'أوقف القارئ'} onPress={stop} />;
  return <Btn soft icon="headphones" t={from > 0 ? 'اسمعها من القارئ' : 'اسمع الآية من القارئ'} onPress={() => void hearAyah(g, from)} />;
}

export function WhySheet({ i, onClose, voice, reciter, from = 0, onComplain }: {
  i: Item | null;
  onClose: () => void;
  /** The take's recording and where the word begins in it (seconds); null when there is none. */
  voice: { uri: string; at: number } | null;
  /** The reciter can be heard here. */
  reciter: boolean;
  /** Where in the ayah the reciter begins (0..1), a little before the word. */
  from?: number;
  /** «قرأتها صحيحة»; absent where no complaint can be sent. */
  onComplain?: (i: Item) => void;
}) {
  useEffect(() => giveWay, [i]);
  // Loaded when there is a recording to play: the player is not needed, or loaded, before that.
  const Own = voice ? (require('./OwnVoice') as typeof import('./OwnVoice')).OwnVoice : null;
  const failed = useListening((l) => !!i && l.state === 'failed');
  return (
    <Sheet open={!!i} onClose={onClose} title={i ? kindTitle(i.kind) : ''} foot={<Mut size={12} align="center">{AI_NOTE}</Mut>}>
      {i ? (
        <>
          <View style={[s.word, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} style={[quranWord(i.ks.length > 1 ? 24 : 30), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
          <Mut align="center">{i.place}</Mut>
          <P>{i.reason}</P>
          <Two>
            {voice && Own && exists(voice.uri) ? <Own key={`${voice.uri}.${voice.at}`} uri={voice.uri} at={voice.at} /> : null}
            {reciter ? <Reciter g={i.g} from={from} /> : null}
          </Two>
          {onComplain ? <Link t="قرأتها صحيحة؟ أخبرنا" onPress={() => onComplain(i)} /> : null}
          {failed ? <Mut align="center">{NO_RECITER}</Mut> : null}
          {i.kind === 'hifz' ? null : <Txt size={12.5} color="#7a6a4a" style={{ lineHeight: 20 }}>هذا ترجيح من النموذج لا حكم، فإن شككت فاعرض قراءتك على شيخ.</Txt>}
        </>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  word: { alignSelf: 'center', borderRadius: 14, paddingHorizontal: 14, minWidth: 120, maxWidth: '100%', alignItems: 'center' },
});
