/** The student's own voice at one word of a take. */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useRef } from 'react';

import { takeAudio } from '@/lib/audioOwner';

import { adtsCut } from '../../recording/adts';
import { Btn } from '../kit';

/** How much of the take is played around the word. */
const BEFORE = 0.4;
const LONG = 4.5;

/**
 * Those seconds of the take as a recording of their own. A take is ADTS, in which a player cannot
 * be moved: asked to begin at the word it began at the take's beginning and stopped before the
 * word. Null where the take is not ADTS (it is then played from its place, as before).
 */
function clipOf(uri: string, from: number): string | null {
  try {
    const d = new Directory(Paths.cache, 'take-clips');
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const out = new File(d, `${uri.replace(/[^A-Za-z0-9]/g, '').slice(-40)}-${Math.round(from * 10)}.aac`);
    if (out.exists && out.size > 0) return out.uri;
    const src = new File(uri);
    const h = src.open();
    let all: Uint8Array;
    try {
      h.offset = 0;
      all = h.readBytes(src.size ?? 0);
    } finally {
      h.close();
    }
    const part = adtsCut(all, from, LONG);
    if (!part) return null;
    // One word's clip at a time is kept.
    for (const f of d.list()) if (f instanceof File) f.delete();
    out.create();
    out.write(part);
    return out.uri;
  } catch {
    return null;
  }
}

/** The student's voice from a moment before the word, for a few seconds. */
export function OwnVoice({ uri, at }: { uri: string; at: number }) {
  const now = useRef<AudioPlayer | null>(null);
  const stop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const end = () => {
    if (stop.current) clearTimeout(stop.current);
    const p = now.current;
    now.current = null;
    try {
      p?.remove();
    } catch {
      /* Gone already. */
    }
  };
  useEffect(() => end, []); // eslint-disable-line react-hooks/exhaustive-deps
  const play = async () => {
    end();
    await takeAudio('recording');
    const from = Math.max(0, at - BEFORE);
    const clip = clipOf(uri, from);
    const p = (now.current = createAudioPlayer({ uri: clip ?? uri }, { updateInterval: 100 }));
    let begun = false;
    p.addListener('playbackStatusUpdate', (s) => {
      if (now.current !== p) return;
      if (!begun && s.isLoaded) {
        begun = true;
        // A clip is the place itself; a take that can be moved in is moved to it.
        void (clip ? Promise.resolve() : p.seekTo(from).catch(() => {})).then(() => {
          if (now.current === p) p.play();
        });
      } else if (s.didJustFinish) end();
    });
    stop.current = setTimeout(end, (LONG + 2) * 1000);
  };
  return <Btn soft icon="mic" t="اسمعها بصوتك" onPress={() => void play()} />;
}
