/** One note explained: what the model likely heard, the student's own voice at that word, and the reciter. */
import { StyleSheet, Text, View } from 'react-native';

import { Txt } from '@/components/ui';
import { AI_NOTE } from '@/tasmee/explain';
import { kindTitle, type Item } from '@/tasmee/results';

import { exists } from '../../recording/files';
import { Btn, Mut, P, Sheet, Two } from '../kit';
import { inkOf, quranWord, softOf } from './kind';

export function WhySheet({ i, onClose, voice, onReciter }: {
  i: Item | null;
  onClose: () => void;
  /** The take's recording and where the word begins in it (seconds); null when there is none. */
  voice: { uri: string; at: number } | null;
  onReciter?: () => void;
}) {
  // Loaded when there is a recording to play: the player is not needed, or loaded, before that.
  const Own = voice ? (require('./OwnVoice') as typeof import('./OwnVoice')).OwnVoice : null;
  return (
    <Sheet open={!!i} onClose={onClose} title={i ? kindTitle(i.kind) : ''} foot={<Mut size={12} align="center">{AI_NOTE}</Mut>}>
      {i ? (
        <>
          <View style={[s.word, { backgroundColor: softOf(i.kind) }]}><Text allowFontScaling={false} style={[quranWord(30), { color: inkOf(i.kind) }]}>{i.word}</Text></View>
          <Mut align="center">{i.place}</Mut>
          <P>{i.reason}</P>
          <Two>
            {voice && Own && exists(voice.uri) ? <Own key={`${voice.uri}.${voice.at}`} uri={voice.uri} at={voice.at} /> : null}
            {onReciter ? <Btn soft icon="headphones" t="اسمع القارئ" onPress={onReciter} /> : null}
          </Two>
          {i.kind === 'hifz' ? null : <Txt size={12.5} color="#7a6a4a" style={{ lineHeight: 20 }}>هذا ترجيح من النموذج لا حكم، فإن شككت فاعرضها على شيخك.</Txt>}
        </>
      ) : null}
    </Sheet>
  );
}

const s = StyleSheet.create({
  word: { alignSelf: 'center', borderRadius: 14, paddingHorizontal: 14, minWidth: 120, alignItems: 'center' },
});
