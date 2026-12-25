/** One ayah from the reciter, once: for a note of the smart تسميع. */
import type { AudioPlayer } from 'expo-audio';

import { freeAudio } from '@/lib/audioFree';
import { registerAudioOwner, takeAudio } from '@/lib/audioOwner';

import { useHifz } from '../store';
import { clip, current, indexOf, openRecite } from './files';
import { listenOnce, stopListening, useListening } from './listen';

let near: AudioPlayer | null = null;
/** Stops the ayah begun from its middle. */
export function stopNear(): void {
  const p = near;
  near = null;
  freeAudio(p);
}
/** Stops it and says so: the student's own recording, or a lecture, is about to play. */
export function giveWay(): void {
  if (!near) return;
  stopNear();
  stopListening();
}
registerAudioOwner('recitation', { isActive: () => near !== null, stop: giveWay });

/**
 * The ayah from the reciter. `from` (0..1): how far into the ayah to begin — a little before a
 * word of it. The reciters' files have no place for each word, so the place is reckoned from the
 * letters before it, and the caller begins a few words early to be on the safe side.
 * The list of reciters is asked for first: the screen that calls may never have shown the listening bar.
 */
export async function hearAyah(g: number, from = 0): Promise<void> {
  stopNear();
  stopListening();
  const here = { a: g, b: g, g, k: 'ayah' as const, at: 1 };
  const failed = () => useListening.setState({ ...here, state: 'failed' });
  useListening.setState({ ...here, state: 'wait' });
  await openRecite();
  const hear = useHifz.getState().prefs.hear;
  const r = current(hear.who);
  if (!r) return failed();
  if (from <= 0) return listenOnce(r, g, hear.speed);
  try {
    const c = await clip(r, await indexOf(r), g);
    if (!c) return failed();
    // Asked for here, not above: screens that only show the note's sheet need not load the player.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createAudioPlayer, setAudioModeAsync } = require('expo-audio') as typeof import('expo-audio');
    await takeAudio('recitation');
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'doNotMix' }).catch(() => {});
    if (useListening.getState().state !== 'wait' || useListening.getState().g !== g) return;
    const p = (near = createAudioPlayer({ uri: c.uri }, { updateInterval: 250 }));
    let begun = false;
    p.addListener('playbackStatusUpdate', (s) => {
      if (near !== p) return;
      if (!begun && s.isLoaded) {
        begun = true;
        void p.seekTo((c.ms * Math.min(from, 0.95)) / 1000).catch(() => {}).then(() => {
          if (near !== p) return;
          p.setPlaybackRate(hear.speed);
          p.play();
          useListening.setState({ ...here, state: 'on' });
        });
      } else if (s.didJustFinish) {
        stopNear();
        stopListening();
      }
    });
  } catch {
    stopNear();
    failed();
  }
}
