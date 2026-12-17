/**
 * The voice between two companions: one LiveKit room of two, and the messages
 * beside it. Small on purpose: the majlis has its own client with its roles and
 * crowds, and only the phone's audio session is shared with it (TRD 11.3).
 */
import type * as LK from 'livekit-client';

import { configureSpeakingAudio, ensureLiveKit, stopLiveAudio } from '@/lib/liveClient';

export type VoiceSink = {
  /** in: heard and hearing · back: the SDK is trying to return · out: it gave up, and a new token is needed. */
  room: (s: 'in' | 'back' | 'out') => void;
  mate: (here: boolean) => void;
  hisMic: (on: boolean) => void;
  mic: (on: boolean) => void;
  msg: (raw: string) => void;
};
const CAPTURE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as const;
const TOPIC = 'pair';

type In = { room: LK.Room; sink: VoiceSink; bitrate: number; want: boolean; was: Record<string, [lost: number, all: number]> };
let now: In | null = null;
/** Asked for before the room was there: kept until it is. */
let wanted = false;

export async function enter(url: string, token: string, bitrate: number, sink: VoiceSink): Promise<void> {
  const { lk } = ensureLiveKit();
  const old = now;
  const room = new lk.Room({ adaptiveStream: false, dynacast: false, disconnectOnPageLeave: false });
  const me: In = (now = { room, sink, bitrate, want: old?.want ?? wanted, was: {} });
  if (old) await old.room.disconnect().catch(() => {});
  const is = () => now === me;
  const E = lk.RoomEvent;
  const tell = () => {
    if (!is()) return;
    const him = [...room.remoteParticipants.values()][0];
    const pub = him?.getTrackPublication(lk.Track.Source.Microphone);
    sink.mate(!!him);
    sink.hisMic(!!pub && !pub.isMuted);
  };
  const mine = () => is() && sink.mic(room.localParticipant.isMicrophoneEnabled);
  for (const e of [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackPublished, E.TrackUnpublished]) room.on(e, tell);
  for (const e of [E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished]) room.on(e, () => { tell(); mine(); });
  room
    .on(E.Reconnecting, () => is() && sink.room('back'))
    .on(E.SignalReconnecting, () => is() && sink.room('back'))
    .on(E.Reconnected, () => { if (is()) { sink.room('in'); tell(); } })
    .on(E.Disconnected, () => is() && sink.room('out'))
    .on(E.DataReceived, (data: Uint8Array, _p?: LK.RemoteParticipant, _k?: LK.DataPacket_Kind, topic?: string) => is() && topic === TOPIC && sink.msg(new TextDecoder().decode(data)));
  await configureSpeakingAudio();
  if (!is()) return;
  await room.connect(url, token, { autoSubscribe: true });
  if (!is()) return void room.disconnect().catch(() => {});
  sink.room('in');
  tell();
  if (me.want) await mic(true).catch(() => {});
}

export async function leave(): Promise<void> {
  const me = now;
  wanted = false;
  if (!me) return;
  now = null;
  await me.room.disconnect().catch(() => {});
  if (!now) await stopLiveAudio().catch(() => {});
}

/** Closing keeps the track, muted: opening it again is at once. */
export async function mic(on: boolean): Promise<void> {
  const me = now;
  wanted = on;
  if (!me) return;
  me.want = on;
  await me.room.localParticipant.setMicrophoneEnabled(on, CAPTURE, { audioPreset: { maxBitrate: me.bitrate }, red: true, dtx: true });
  if (now === me) me.sink.mic(me.room.localParticipant.isMicrophoneEnabled);
}

/** Arrives in order or not at all; when it does not, the state is exchanged at the next meeting. */
export function tell(raw: string): void {
  now?.room.localParticipant.publishData(new TextEncoder().encode(raw), { reliable: true, topic: TOPIC }).catch(() => {});
}

/** Since it was last asked: the worse of the two ways. */
export async function quality(): Promise<{ loss: number; rtt: number } | null> {
  const me = now;
  if (!me || !sdkIn(me.room)) return null;
  const share = (k: string, lost: number, all: number) => {
    const [l, a] = me.was[k] ?? [0, 0];
    me.was[k] = [lost, all];
    return all > a && lost >= l ? (lost - l) / (all - a + (lost - l)) : 0;
  };
  try {
    const { lk } = ensureLiveKit();
    const out = me.room.localParticipant.getTrackPublication(lk.Track.Source.Microphone)?.track as LK.LocalAudioTrack | undefined;
    const him = [...me.room.remoteParticipants.values()][0]?.getTrackPublication(lk.Track.Source.Microphone)?.track as LK.RemoteAudioTrack | undefined;
    const [x, y] = [await out?.getSenderStats(), await him?.getReceiverStats()];
    return {
      loss: Math.max(x ? share('out', x.packetsLost ?? 0, x.packetsSent ?? 0) : 0, y ? share('in', y.packetsLost ?? 0, (y as { packetsReceived?: number }).packetsReceived ?? 0) : 0),
      rtt: Math.round((x?.roundTripTime ?? 0) * 1000),
    };
  } catch {
    return null;
  }
}
const sdkIn = (room: LK.Room) => room.state === 'connected';
