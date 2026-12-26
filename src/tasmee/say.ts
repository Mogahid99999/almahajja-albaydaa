/**
 * The app says words of the Quran aloud: a recording per word, each stopped on, one after another.
 * The recordings are on our own server and on the phone (./words.ts); where the build does not know
 * the server the app says nothing and the settings do not offer it.
 */
import type { AudioPlayer } from 'expo-audio';

import { canSay, wordClip, type Spot } from './words';

export { canSay, spotOf, type Spot } from './words';

/** Silence between two words, and how long one word may take to come before it is given up. */
const GAP_MS = 250;
const WORD_MAX_MS = 8000;

let run = 0;
let player: AudioPlayer | null = null;
const free = () => {
  const p = player;
  player = null;
  try {
    p?.remove();
  } catch {
    /* Gone already. */
  }
};
export function stopSaying(): void {
  run++;
  free();
}

/** Says these words one after another. Resolves when the last has ended, or it was stopped; never rejects. */
export function say(spots: readonly Spot[]): Promise<void> {
  stopSaying();
  const mine = run;
  if (!canSay() || !spots.length) return Promise.resolve();
  // Asked for here: screens that only carry the session need not load the player.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createAudioPlayer, setAudioModeAsync } = require('expo-audio') as typeof import('expo-audio');
  return new Promise((done) => {
    // The engine that listens holds the audio focus and stops hearing for good when it is taken
    // from it: these words are played beside it, never in its place.
    const mixed = setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
    const next = (i: number) => {
      free();
      if (mine !== run || i >= spots.length) return done();
      let over = false;
      const on = () => {
        if (over) return;
        over = true;
        clearTimeout(late);
        // Nothing is waited for after the last word: he may answer at once, and what he says while the
        // app still counts as speaking is lost.
        if (i + 1 < spots.length) setTimeout(() => next(i + 1), GAP_MS);
        else next(i + 1);
      };
      // A word that is not on the phone and cannot be had in time is passed over.
      const late = setTimeout(on, WORD_MAX_MS);
      wordClip(spots[i]).then((uri) => {
        if (over || mine !== run) return;
        // On iPhone a player that ends lets the audio session go, and the microphone with it: not this one.
        const p = (player = createAudioPlayer({ uri }, { updateInterval: 100, keepAudioSessionActive: true }));
        let begun = false;
        p.addListener('playbackStatusUpdate', (s) => {
          if (player !== p) return;
          if (!begun && s.isLoaded) {
            begun = true;
            p.play();
          } else if (s.didJustFinish) on();
        });
      }).catch(on);
    };
    void mixed.then(() => next(0));
  });
}
