/**
 * The iPhone's one audio session, shared by three: the engine's microphone, the recording of the
 * student's voice beside it, and the words the app may say. All ask for the same mode, so none
 * takes the input from another when it begins. Android has no such mode: nothing is done there.
 */
import { Platform } from 'react-native';

import { takeAudio } from '@/lib/audioOwner';

const audio = () => require('expo-audio') as typeof import('expo-audio');
/** Long enough for the recording beside the take to be closed by its own hand. */
const AFTER_MS = 400;

/** Before the microphone is opened. */
export async function openMic(): Promise<void> {
  if (Platform.OS !== 'ios') return;
  await takeAudio('recording');
  await audio().setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: 'mixWithOthers' });
}

/** After a take: back to playing, unless another take has begun (`free` says). Without it a lecture played next would be low or silent. */
export function closeMic(free: () => boolean): void {
  if (Platform.OS !== 'ios') return;
  setTimeout(async () => {
    if (!free()) return;
    try {
      await audio().setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
    } catch {
      // The next player asks for its own mode.
    }
  }, AFTER_MS);
}
