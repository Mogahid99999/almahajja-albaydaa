/** Listening to one recording, under the text or in the list. */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Txt } from '@/components/ui';
import { useAudioOwner } from '@/hooks/useAudioOwner';
import { takeAudio } from '@/lib/audioOwner';

import { minSec } from '../model/words';
import { C, Ic, Mut } from '../ui/kit';
import type { Recording } from '.';
import { exists } from './files';

export function RecPlayer({ r, dark }: { r: Pick<Recording, 'uri' | 'seconds'>; dark?: boolean }) {
  const [here] = useState(() => exists(r.uri));
  const player = useAudioPlayer(here ? { uri: r.uri } : null, { updateInterval: 250 });
  const s = useAudioPlayerStatus(player);
  const [wide, setWide] = useState(0);
  const pause = () => {
    try {
      player.pause();
    } catch {
      /* Released with the screen. */
    }
  };
  useAudioOwner('recording', s.playing, pause);
  useEffect(() => {
    if (s.didJustFinish) void player.seekTo(0).then(pause).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.didJustFinish]);
  if (!here) return <Mut>ملف التسجيل غير موجود. ربما حُذف أو نُقل من خارج التطبيق.</Mut>;
  const all = s.duration && Number.isFinite(s.duration) ? s.duration : r.seconds;
  const f = all ? Math.min(1, s.currentTime / all) : 0;
  const toggle = async () => {
    if (s.playing) return pause();
    await takeAudio('recording');
    player.play();
  };
  return (
    <View style={[st.box, dark && { backgroundColor: C.surfaceInset }]}>
      <Pressable onPress={() => void toggle()} accessibilityRole="button" accessibilityLabel={s.playing ? 'إيقاف الاستماع مؤقتًا' : 'الاستماع إلى التسجيل'} style={({ pressed }) => [st.play, pressed && { opacity: 0.8 }]}>
        <Ic name={s.playing ? 'pause' : 'play'} size={21} color={C.onTealPrimary} />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row' }}><Txt size={14.5} weight="semibold" style={{ flex: 1, lineHeight: 23 }}>تسجيلك</Txt><Mut>{`${minSec(s.currentTime)} من ${minSec(all)}`}</Mut></View>
        <Pressable onLayout={(e) => setWide(e.nativeEvent.layout.width)} accessibilityRole="adjustable" accessibilityLabel="موضع الاستماع" accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => void player.seekTo(Math.max(0, Math.min(all, s.currentTime + (e.nativeEvent.actionName === 'increment' ? 10 : -10))))}
          onPress={(e) => wide && void player.seekTo((1 - e.nativeEvent.locationX / wide) * all)} style={st.reach}>
          <View style={st.track}><View style={[st.fill, { width: `${f * 100}%` }]} /></View>
        </Pressable>
      </View>
    </View>
  );
}
const st = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, backgroundColor: C.field, borderWidth: 1, borderColor: C.borderSand2, padding: 10 },
  play: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.primaryTeal, alignItems: 'center', justifyContent: 'center' },
  reach: { height: 24, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3, backgroundColor: C.surfaceTrack, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: C.primaryTeal600 },
});
