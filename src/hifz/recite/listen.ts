/**
 * Listening to a passage. Each ayah is its own file, put one after another in a
 * native playlist, so repeating one never lets the next be heard, and it goes on
 * with the screen off. A few are made ready ahead; the rest as they are needed.
 *
 * The playlist has no place on the lock screen, and no hold on Android in the
 * background. A second player, silent and endless, has both: what is pressed
 * there is done here.
 */
import { createAudioPlayer, createAudioPlaylist, setAudioModeAsync, type AudioPlayer, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import { create } from 'zustand';

import { freeAudio } from '@/lib/audioFree';
import { registerAudioOwner, takeAudio } from '@/lib/audioOwner';
import { quiet } from '@/lib/quietStore';
import { noteAudio } from '@/quran/usage';

import { passage } from '../model/words';
import type { Index, Reciter } from './catalog';
import { clip, indexOf, silence, tidyClips } from './files';
import { sounds, unitOf, type Loop, type Order, type Sound } from './steps';

export type How = { loop: Loop; n: number; gap: number; speed: number };
export type Listening = {
  /** «wait»: what comes next is still on its way. */
  state: 'off' | 'wait' | 'on' | 'paused' | 'failed';
  a: number;
  b: number;
  /** The ayah being recited. */
  g: number;
  k: Sound['k'];
  at: number;
};
const OFF: Listening = { state: 'off', a: -1, b: -1, g: -1, k: 'ayah', at: 1 };
export const useListening = quiet(create<Listening>(() => OFF));
const { getState: get, setState: set } = useListening;
const AHEAD = 6;

type Run = {
  order: Order;
  r: Reciter;
  how: How;
  next: Generator<Sound>;
  /** Made with the first sound: an empty playlist does not start on every phone. */
  list: AudioPlaylist | null;
  /** What was put in the playlist, by place. null: the end. */
  put: (Sound | null)[];
  filling: boolean;
  /** All that was put has been heard, and the next is not here yet. */
  starved: boolean;
};
let run: Run | null = null;
/** Changed while paused: nothing plays, and the next press begins from the same ayah this way. */
let held: { r: Reciter; how: How } | null = null;
let calm: AudioPlayer | null = null;
/** The silent player was seen playing since the last press: only then is its stopping the student's. */
let calmOn = false;

const active = () => get().state === 'on' || get().state === 'wait';
registerAudioOwner('recitation', { isActive: active, stop: () => pause() });

// ── The lock screen ──
function hold(r: Reciter, a: number, b: number): void {
  try {
    if (!calm) {
      calm = createAudioPlayer({ uri: silence(30_000) }, { updateInterval: 1000 });
      calm.loop = true;
      calm.addListener('playbackStatusUpdate', (s) => {
        if (s.playing) {
          calmOn = true;
          if (get().state === 'paused') void resume();
        } else if (calmOn && active() && !s.isBuffering) pause();
      });
      // The patched player's own buttons (patches/expo-audio).
      (calm as unknown as { addListener: (e: string, f: (x: { action: string }) => void) => void }).addListener('mediaControlAction', (x) => step(x.action === 'next' ? 1 : -1));
    }
    calm.setActiveForLockScreen(true, { title: passage(a, b), artist: r.name });
  } catch (e) {
    console.warn('recite: lock screen', e instanceof Error ? e.message : '');
  }
}
function calmly(on: boolean): void {
  calmOn = false;
  try {
    if (on) calm?.play();
    else calm?.pause();
  } catch {
    /* Listening goes on without it. */
  }
}
function letGo(): void {
  const x = calm;
  calm = null;
  calmOn = false;
  try {
    x?.setActiveForLockScreen(false);
  } catch {
    /* Gone already. */
  }
  freeAudio(x);
}

// ── The playlist ──
function drop(): void {
  const x = run;
  run = null;
  try {
    x?.list?.pause();
  } catch {
    /* Gone already. */
  }
  freeAudio(x?.list);
}
function put(me: Run, uri: string, what: Sound | null): void {
  me.put.push(what);
  if (!me.list) {
    const list = (me.list = createAudioPlaylist({ sources: [{ uri }], updateInterval: 500 }));
    list.addListener('trackChanged', (e) => run === me && reached(me, e.currentIndex));
    list.addListener('playlistStatusUpdate', (s) => run === me && heard(me, s));
    reached(me, 0);
    start(me);
    return;
  }
  me.list.add({ uri });
  if (!me.starved) return;
  me.starved = false;
  me.list.skipTo(me.put.length - 1);
  reached(me, me.put.length - 1);
  if (get().state !== 'paused') start(me);
}
function start(me: Run): void {
  if (get().state === 'paused') return;
  me.list?.play();
  if (me.list) me.list.playbackRate = me.how.speed;
  calmly(true);
  set({ state: 'on' });
}
function reached(me: Run, i: number): void {
  const x = me.put[i];
  if (x === null) return stopListening();
  if (x) set({ g: x.g, k: x.k, at: x.at });
  void fill(me);
}
function heard(me: Run, s: AudioPlaylistStatus): void {
  if (s.playing || s.isBuffering || get().state !== 'on') return;
  const atEnd = s.currentIndex === me.put.length - 1 && s.duration > 0 && s.currentTime >= s.duration - 0.3;
  if (atEnd && me.put.at(-1) === null) return stopListening();
  if (atEnd) {
    me.starved = true;
    set({ state: 'wait' });
    void fill(me);
  }
}
/** A few sounds ahead of the one being heard. */
async function fill(me: Run): Promise<void> {
  if (me.filling) return;
  me.filling = true;
  try {
    const x: Index = await indexOf(me.r);
    while (run === me && me.put.at(-1) !== null && me.put.length - 1 - (me.list?.currentIndex ?? 0) < AHEAD) {
      const { value: s, done } = me.next.next();
      if (done) {
        put(me, silence(100), null);
        break;
      }
      if (s.k === 'gap') {
        let ms = 0;
        for (let g = s.g; g <= (s.to ?? s.g); g++) ms += x.ms[g];
        put(me, silence(ms * me.order.gap), s);
      }
      else {
        const c = await clip(me.r, x, s.g, s.k === 'basmala');
        if (run !== me) return;
        if (c) put(me, c.uri, s);
      }
    }
  } catch (e) {
    console.warn('recite:', e instanceof Error ? e.message : '');
    if (run !== me) return;
    // What is already in the playlist is heard to its end by the next press.
    const { g } = get();
    drop();
    letGo();
    set({ state: 'failed', g });
  } finally {
    me.filling = false;
  }
}

// ── What the student does ──
let turn = 0;
const joins = new Map<string, ReadonlySet<number>>();
/** The reciter's ayat joined to the next (index.json); none when it cannot be read now, as before. */
async function joinsOf(r: Reciter): Promise<ReadonlySet<number>> {
  const x = await indexOf(r).catch(() => null);
  const J = new Set(x?.join ?? []);
  joins.set(r.id, J);
  return J;
}
export async function listen(r: Reciter, a: number, b: number, from: number, how: How): Promise<void> {
  const mine = ++turn;
  held = null;
  drop();
  set({ state: 'wait', a, b, g: from, k: 'ayah', at: 1 });
  await takeAudio('recitation');
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
  if (mine !== turn) return;
  if (!calm) tidyClips();
  const join = await joinsOf(r);
  if (mine !== turn) return;
  // Begun where the reciter began: never between two ayat he recited as one.
  from = unitOf(from, join)[0];
  set({ g: from });
  hold(r, a, b);
  const order: Order = { a, b, from, loop: how.loop, n: how.n, gap: how.gap, join };
  run = { order, r, how, next: sounds(order), list: null, put: [], filling: false, starved: false };
  heardFor(r.id);
  await fill(run);
}
/** One ayah, once, whatever the repeating is set to; with it, those the reciter recited as one with it. */
export async function listenOnce(r: Reciter, g: number, speed: number): Promise<void> {
  const [a, b] = unitOf(g, await joinsOf(r));
  return listen(r, a, b, a, { loop: 'none', n: 1, gap: 0, speed });
}
/** How long each reciter was listened to, for the dashboard: from a press of play to a pause or the end. */
let since: { id: string; at: number } | null = null;
function heardFor(id?: string): void {
  if (since) noteAudio(since.id, { sec: Math.min(3 * 3600, (Date.now() - since.at) / 1000) });
  since = id ? { id, at: Date.now() } : null;
}
export function pause(): void {
  if (!active()) return;
  set({ state: 'paused' });
  heardFor();
  try {
    run?.list?.pause();
  } catch {
    /* Gone already. */
  }
  calmly(false);
}
export async function resume(): Promise<void> {
  const me = run;
  const { state, a, b, g } = get();
  if (state !== 'paused') return;
  if (!me) return held ? listen(held.r, a, b, g, held.how) : undefined;
  set({ state: 'wait' });
  await takeAudio('recitation');
  if (run !== me || get().state !== 'wait') return;
  heardFor(me.r.id);
  if (me.list && !me.starved) start(me);
  else void fill(me);
}
/** Finished, or left. */
export function stopListening(): void {
  turn++;
  held = null;
  heardFor();
  drop();
  letGo();
  set(OFF);
}
/** To the ayah before or after: past all those heard as one with it. */
export function step(by: 1 | -1): void {
  const me = run ?? held;
  if (!me) return;
  const { a, b, g } = get();
  const J = joins.get(me.r.id);
  const [s, e] = unitOf(g, J);
  void listen(me.r, a, b, Math.min(b, Math.max(a, by === 1 ? e + 1 : unitOf(s - 1, J)[0])), me.how);
}
/** Another reciter, or another way of repeating: from the same ayah. The speed changes at once. */
export function changeHow(r: Reciter, how: How): void {
  const me = run;
  if (!me) {
    if (held) held = { r, how };
    return;
  }
  const same = me.r.id === r.id && me.how.loop === how.loop && me.how.n === how.n && me.how.gap === how.gap;
  if (same) {
    me.how = how;
    if (me.list) me.list.playbackRate = how.speed;
    return;
  }
  const was = get();
  if (active()) void listen(r, me.order.a, me.order.b, was.g, how);
  else if (was.state === 'paused') {
    turn++;
    drop();
    held = { r, how };
  } else stopListening();
}
