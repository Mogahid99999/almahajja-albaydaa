/**
 * What of the Quran this phone used each day, for «القرآن الكريم» in the admin
 * dashboard (0193) and for المداومة, where a page really read counts the day (READ,
 * 0199). Bits of the day, listening per reciter and how the memorization
 * record synced: never a page, an ayah, a note or a recording.
 *
 * Kept on the phone until the server has it, so a day spent offline is counted
 * when the connection returns. A new bit goes after a few seconds; counters alone
 * wait for the next bit or the next opening of the app. Each batch carries an id:
 * sent twice, counted once.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { onlineManager } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { noteReviewMoment } from '@/lib/storeReview';
import { sendQuranTouch, type QuranTouch } from '@/api/quranUsage';

export const QU = { MUSHAF: 1, OPEN: 2, START: 4, DONE: 8, EXAM: 16, LISTEN: 32, PAIR: 64, READ: 128 } as const;

type Day = { f: number; ok: number; fail: number; ms: number };
type Audio = { sec: number; dl: number; kb: number; err: number };
type State = {
  /** Waiting to go, by day. */
  d: Record<string, Day>;
  /** Waiting to go, by `${day}|${reciter}`. */
  a: Record<string, Audio>;
  /** Bits the server already has, by day: the last 15 days. */
  sent: Record<string, number>;
};
const KEY = 'riwaq-quran-usage';
const WAIT_MS = 3000;

/** The phone's own day, as the memorization record counts it (days since 1970-01-01). */
export const today = (now = new Date()): number => Math.floor((now.getTime() - now.getTimezoneOffset() * 60_000) / 86_400_000);
// Read once at load: a flush that runs late (its 3 s timer) must not touch Platform again.
const PF: 'a' | 'i' | 'w' = Platform.OS === 'ios' ? 'i' : Platform.OS === 'android' ? 'a' : 'w';
const pf = (): 'a' | 'i' | 'w' => PF;
const uuid = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });

let st: State = { d: {}, a: {}, sent: {} };
let loaded: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let busy = false;

function load(): Promise<void> {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((raw) => {
      const x = raw ? (JSON.parse(raw) as Partial<State>) : null;
      // What was noted before the file was read is kept: it is newer.
      if (x) st = { d: { ...x.d, ...merge(x.d ?? {}, st.d) }, a: { ...x.a, ...mergeAudio(x.a ?? {}, st.a) }, sent: { ...x.sent, ...st.sent } };
    })
    .catch(() => {});
  return loaded;
}
function merge(old: Record<string, Day>, now: Record<string, Day>): Record<string, Day> {
  const out: Record<string, Day> = {};
  for (const [k, v] of Object.entries(now)) {
    const o = old[k];
    out[k] = o ? { f: o.f | v.f, ok: o.ok + v.ok, fail: o.fail + v.fail, ms: o.ms + v.ms } : v;
  }
  return out;
}
function mergeAudio(old: Record<string, Audio>, now: Record<string, Audio>): Record<string, Audio> {
  const out: Record<string, Audio> = {};
  for (const [k, v] of Object.entries(now)) {
    const o = old[k];
    out[k] = o ? { sec: o.sec + v.sec, dl: o.dl + v.dl, kb: o.kb + v.kb, err: o.err + v.err } : v;
  }
  return out;
}
/** After the file was read: otherwise what was noted meanwhile would be in it and counted twice. */
const save = () => void load().then(() => AsyncStorage.setItem(KEY, JSON.stringify(st))).catch(() => {});
const dayOf = (k: string | number): Day => (st.d[k] ??= { f: 0, ok: 0, fail: 0, ms: 0 });

function soon(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flushQuranUsage();
  }, WAIT_MS);
}

/** Something was used today. Goes only when the server does not have it yet. */
export function markQuran(bit: number, now = new Date()): void {
  // A page read or a session done: asked for a rating once he has left it (src/lib/storeReview.ts).
  if (bit & (QU.READ | QU.DONE)) noteReviewMoment();
  const day = today(now);
  if (((st.sent[day] ?? 0) | (st.d[day]?.f ?? 0)) & bit) return;
  dayOf(day).f |= bit;
  save();
  soon();
}
/** Listening to a reciter: seconds heard, files downloaded and their size, failures. */
export function noteAudio(reciter: string, x: Partial<Audio>, now = new Date()): void {
  if (!/^[a-z0-9-]{2,32}$/.test(reciter)) return;
  const k = `${today(now)}|${reciter}`;
  const a = (st.a[k] ??= { sec: 0, dl: 0, kb: 0, err: 0 });
  a.sec += Math.max(0, Math.round(x.sec ?? 0));
  a.dl += Math.max(0, x.dl ?? 0);
  a.kb += Math.max(0, Math.round(x.kb ?? 0));
  a.err += Math.max(0, x.err ?? 0);
  if (x.sec || x.dl) markQuran(QU.LISTEN, now);
  else save();
}
/** One exchange of the memorization record with the server. */
export function noteSync(ok: boolean, ms: number, now = new Date()): void {
  const d = dayOf(today(now));
  if (ok) {
    d.ok++;
    d.ms += Math.max(0, Math.round(ms));
  } else d.fail++;
  save();
}

/** Send what waits. Called a few seconds after a new bit, and when the app opens. */
export async function flushQuranUsage(): Promise<void> {
  await load();
  if (busy || !onlineManager.isOnline()) return;
  const days = Object.entries(st.d);
  const audio = Object.entries(st.a);
  if (!days.length && !audio.length) return;
  const min = today() - 14;
  const p: QuranTouch = {
    id: uuid(),
    pf: pf(),
    d: days.filter(([k]) => Number(k) >= min).slice(-20).map(([k, v]) => [Number(k), v.f, v.ok, v.fail, v.ms]),
    a: audio
      .map(([k, v]) => [Number(k.split('|')[0]), k.split('|')[1], v.sec, v.dl, v.kb, v.err] as QuranTouch['a'][number])
      .filter((x) => x[0] >= min)
      .slice(-60),
  };
  busy = true;
  const was = st;
  st = { ...st, d: {}, a: {} };
  try {
    await sendQuranTouch(p);
    const sent = { ...st.sent };
    for (const [k, v] of days) sent[k] = (sent[k] ?? 0) | v.f;
    for (const k of Object.keys(sent)) if (Number(k) < min) delete sent[k];
    st = { ...st, sent };
  } catch {
    // Not sent: put it back under whatever was noted meanwhile.
    st = { d: { ...was.d, ...merge(was.d, st.d) }, a: { ...was.a, ...mergeAudio(was.a, st.a) }, sent: st.sent };
  } finally {
    busy = false;
    save();
  }
}

/** Tests only. */
export const resetQuranUsage = (): void => {
  st = { d: {}, a: {}, sent: {} };
  loaded = null;
  if (timer) clearTimeout(timer);
  timer = null;
  busy = false;
};
