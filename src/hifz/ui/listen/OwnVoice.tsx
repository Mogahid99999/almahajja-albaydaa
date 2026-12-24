/** The student's own voice at one word of a take. */
import { useAudioPlayer } from 'expo-audio';
import { useEffect, useRef } from 'react';

import { takeAudio } from '@/lib/audioOwner';

import { Btn } from '../kit';

/** How much of the take is played around the word. */
const BEFORE = 0.4;
const LONG = 4.5;

/** The student's voice from a moment before the word, for a few seconds. */
export function OwnVoice({ uri, at }: { uri: string; at: number }) {
  const player = useAudioPlayer({ uri });
  const stop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pause = () => {
    if (stop.current) clearTimeout(stop.current);
    try {
      player.pause();
    } catch {
      /* Released with the sheet. */
    }
  };
  useEffect(() => pause, []); // eslint-disable-line react-hooks/exhaustive-deps
  const play = async () => {
    pause();
    await takeAudio('recording');
    await player.seekTo(Math.max(0, at - BEFORE)).catch(() => {});
    player.play();
    stop.current = setTimeout(pause, LONG * 1000);
  };
  return <Btn soft icon="mic" t="اسمعها بصوتك" onPress={() => void play()} />;
}
