/**
 * Recording during a session. Whatever stops it (a call, leaving the app, a full
 * phone, a live lecture), what was recorded so far stays.
 */
import { AudioQuality, IOSOutputFormat, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { Paths } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAudioOwner } from '@/hooks/useAudioOwner';
import { takeAudio } from '@/lib/audioOwner';

import { liveAudio } from '../../../modules/live-audio';
import { copyVoice } from '@/tasmee/report';
import { say } from '../store';
import { beginTake, endTake, letGo, removeRecording, saveTake, type Recording } from '.';

/** ADTS: readable up to the last moment even if the app is killed (ت3). */
const FORMAT: RecordingOptions & { directory: 'document' } = {
  directory: 'document',
  extension: '.aac',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 48000,
  android: { outputFormat: 'aac_adts', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: {},
};
const ROOM = 50 * 1048576;
const AWAKE = 'hifz-recording';
const forPlaying = () => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
const roomLeft = (): number => {
  try {
    return Paths.availableDiskSpace;
  } catch {
    return Infinity;
  }
};

export type Take = {
  state: '' | 'on' | 'done';
  rec: Recording | null;
  /** Seconds of the take under way. */
  now: () => number;
  /** `quiet`: beside the smart تسميع, which says what happens itself: nothing is said from here, at the start or when it stops. */
  start: (x: { session: string; a: number; b: number; quiet?: boolean }) => Promise<boolean>;
  /** When the take under way began, on the phone's clock (0 when none). */
  startedAt: () => number;
  stop: (why?: string) => Promise<void>;
  save: () => Promise<void>;
  /** Put aside; gives the way back. */
  drop: () => Promise<() => void>;
};
export function useTake(): Take {
  const recorder = useAudioRecorder(FORMAT);
  const [state, setState] = useState<Take['state']>('');
  const [rec, setRec] = useState<Recording | null>(null);
  const on = useRef<{ id: string; from: number } | null>(null);
  const busy = useRef(false);
  const quiet = useRef(false);
  const began = useRef(0);
  const tell = (t: string) => void (quiet.current || say(t));
  const now = () => (on.current ? (Date.now() - on.current.from) / 1000 : rec?.seconds ?? 0);

  async function stop(why?: string): Promise<void> {
    const x = on.current;
    if (!x) return;
    on.current = null;
    const seconds = (Date.now() - x.from) / 1000;
    liveAudio?.stopMicWatch?.();
    void deactivateKeepAwake(AWAKE);
    await recorder.stop().catch(() => {});
    copyVoice(recorder.uri, x.from);
    await forPlaying();
    setRec(await endTake(x.id, seconds));
    setState('done');
    if (why) tell(why);
  }
  async function start(x: { session: string; a: number; b: number; quiet?: boolean }): Promise<boolean> {
    if (on.current || busy.current) return false;
    busy.current = true;
    quiet.current = !!x.quiet;
    try {
      // Beside the listening the permission is already settled: asking again would cover the app for a moment.
      const perm = x.quiet ? await getRecordingPermissionsAsync() : await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        tell(perm.canAskAgain ? 'لا يمكن التسجيل دون إذن الميكروفون' : 'إذن الميكروفون مرفوض. فعّله من إعدادات الهاتف لتسجّل');
        return false;
      }
      if (roomLeft() < ROOM) {
        tell('المساحة الباقية في الهاتف لا تكفي للتسجيل');
        return false;
      }
      await takeAudio('recording');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!recorder.uri) throw new Error('no file');
      const made = await beginTake({ session: x.session, a: x.a, b: x.b, uri: recorder.uri });
      recorder.record();
      on.current = { id: made.id, from: Date.now() };
      began.current = on.current.from;
      setRec(made);
      setState('on');
      liveAudio?.startMicWatch?.();
      void activateKeepAwakeAsync(AWAKE).catch(() => {});
      return true;
    } catch {
      await forPlaying();
      tell('تعذّر بدء التسجيل');
      return false;
    } finally {
      busy.current = false;
    }
  }
  async function save(): Promise<void> {
    if (rec) await saveTake(rec.id);
    setState('');
    setRec(null);
  }
  async function drop(): Promise<() => void> {
    await stop();
    const x = rec;
    const back = x ? await removeRecording(x.id) : () => {};
    setState('');
    setRec(null);
    return () => {
      back();
      setRec(x);
      setState('done');
    };
  }

  useAudioOwner('recording', state === 'on', () => stop('توقف التسجيل لبدء صوت آخر، وبقي ما سُجّل.'));
  const halt = useRef(stop);
  halt.current = stop;
  useEffect(() => {
    if (state !== 'on') return;
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'background') void halt.current('توقف التسجيل عند خروجك من التطبيق، وبقي ما سُجّل.');
    });
    const mic = liveAudio?.addListener?.('onMicSilenced', (e) => {
      if (e.silenced) void halt.current('أخذ الميكروفونَ اتصالٌ أو تطبيق آخر، فتوقف التسجيل وبقي ما سُجّل.');
    });
    const room = setInterval(() => {
      if (roomLeft() < ROOM) void halt.current('امتلأت ذاكرة الهاتف، فتوقف التسجيل وبقي ما سُجّل.');
    }, 5000);
    return () => {
      app.remove();
      mic?.remove();
      clearInterval(room);
    };
  }, [state]);
  // The screen goes while recording: stopped, and found again as a take not saved.
  useEffect(() => () => void halt.current().finally(letGo), []);
  return { state, rec, now, start, stop, save, drop, startedAt: () => began.current };
}
