/**
 * The live recitation on this phone, from asking to its summary (TRD 11). Two
 * lines lead out of it: to the coordinator, which says when it begins and when
 * it ended, and to the companion, over the room's own messages (model.ts).
 *
 * What the two did is kept on this phone after every message, so nothing that
 * happens to either line, or to the app, loses it.
 */
import { markQuran, QU } from '@/quran/usage';
import { Alert, AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import { create } from 'zustand';

import { HifzRefused } from '@/api/hifz';
import { pairAsk, pairFinish, pairNo, pairOff, pairTicket, type PairReply } from '@/api/hifzPair';
import { audioInTheWayOf, registerAudioOwner, takeAudio } from '@/lib/audioOwner';
import { onReconnect } from '@/lib/connectivity';
import { requestMicPermission } from '@/lib/liveClient';
import { backgroundTimers, onLiveForegroundLeave, startLiveForeground, stopLiveForeground } from '../../../modules/live-foreground';

import { newId } from '../engine/events';
import type { Seg } from '../engine/segs';
import { dayOf, passage } from '../model/words';
import { keepNote, readNote, say, useHifz } from '../store';
import { refreshSocial, useSocial } from '../social';
import { firstName } from '../social/words';
import * as M from './model';
import type { Msg, PMark, Shared, Side } from './model';
import { summaryOf, type Summary, type Why } from './summary';
import * as voice from './voice';

export type Line = { st: 'wait' | 'queue' | 'call' | 'on'; why: '' | 'off' | 'live' | 'cool' | 'soon' | 'full' | 'busy'; pos: number; mate: boolean; told: boolean; msg: string };
/** What both phones must know to come back to it. */
type Kept = { id: string; ws: string; resume: string; side: Side; name: string; first: boolean; seg: Seg; at: number; live: boolean; s: Shared | null; met: boolean; from: number; until: number };
export type Banner = { k: 'hint'; g: number; at: number } | { k: 'help' } | { k: 'kill' } | { k: 'old' };
export type PairState = {
  /** ask: our server is being asked · wait: for the companion or a place · live. */
  phase: 'none' | 'ask' | 'wait' | 'live';
  now: Kept | null;
  line: Line | null;
  /** The coordinator is reached. */
  net: boolean;
  room: 'in' | 'back' | 'out';
  /** The companion is in the room. */
  here: boolean;
  /** Since when one of the two is away. */
  lost: number | null;
  mic: boolean;
  hisMic: boolean;
  banner: Banner | null;
  /** Ended, and not saved yet. */
  sum: Summary | null;
};
const NONE: PairState = { phase: 'none', now: null, line: null, net: false, room: 'out', here: false, lost: null, mic: false, hisMic: false, banner: null, sum: null };
export const usePair = create<PairState>(() => NONE);
const { getState: get, setState: set } = usePair;

export const SESSION_MS = 45 * 60_000;
export const WARN_MS = 5 * 60_000;
export const DROP_MS = 3 * 60_000;
const KEEP_MS = 3 * 3_600_000;
const BACK = [1000, 2000, 4000, 8000, 15_000];
// React Native's own timers stop behind the lock screen on Android.
const T = backgroundTimers ?? { setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms) as unknown as number, clearTimeout: (t?: number) => clearTimeout(t), setInterval: (f: () => void, ms?: number) => setInterval(f, ms) as unknown as number, clearInterval: (t?: number) => clearInterval(t) };
export const canPair = Platform.OS !== 'web';

let who: string | null = null;
let sock: WebSocket | null = null;
let again: number | undefined;
let tries = 0;
let beat: number | undefined;
let beats = 0;
let calling = false;
/** The session's screen is in front: only then is the microphone opened by itself. */
let shown = false;
let stops: (() => void)[] = [];
let receipts: string[] = [];
let joining = false;
let offLeave: (() => void) | null = null;

const front = () => AppState.currentState === 'active';
const keep = () => void keepNote('pair', JSON.stringify(get().now)).catch(() => {});
function change(x: Partial<Kept>): void {
  const { now } = get();
  if (!now) return;
  set({ now: { ...now, ...x } });
  keep();
}
export const meOf = (now: Kept): 'me' | 'him' => (now.s?.role === now.side ? 'me' : 'him');

// ── Asking and answering ──
const OFF = 'نعتذر، التسميع المشترك متوقف مؤقتًا. سنعيده قريبًا بإذن الله.';
async function allowed(): Promise<boolean> {
  try {
    await requestMicPermission();
    return true;
  } catch {
    say('يحتاج التسميع إلى الميكروفون. اسمح به من إعدادات الهاتف.');
    return false;
  }
}
async function open(call: () => Promise<PairReply>, x: Pick<Kept, 'id' | 'side' | 'first' | 'seg'>): Promise<boolean> {
  const mate = useSocial.getState().snap?.mate;
  if (!who || !mate || get().phase !== 'none' || !(await allowed()) || get().phase !== 'none') return false;
  const mine = who;
  set({ ...NONE, sum: get().sum, phase: 'ask' });
  try {
    const r = await call();
    if (who !== mine || get().phase !== 'ask') return false;
    if ('ticket' in r) {
      set({ phase: 'wait', now: { ...x, id: r.id, ws: r.ws, resume: '', name: mate.name, at: Date.now(), live: false, s: null, met: false, from: 0, until: 0 } });
      dial(r.ticket);
      return true;
    }
    set({ phase: 'none' });
    if (r.why === 'his') say('طلب رفيقك التسميع في اللحظة نفسها. اقبله لتبدآ.');
    else say(r.why === 'limit' ? 'طلبت التسميع كثيرًا اليوم. عد غدًا إن شاء الله.' : 'لم يعد هذا الطلب قائمًا');
  } catch (e) {
    if (who !== mine) return false;
    set({ phase: 'none' });
    say(e instanceof HifzRefused ? OFF : 'تعذّر الاتصال. حاول مرة أخرى.');
  }
  void refreshSocial(true);
  return false;
}
/** `first`: I recite first. */
export function ask(first: boolean, seg: Seg): Promise<boolean> {
  const id = newId();
  return open(() => pairAsk(id, useSocial.getState().snap!.mate!.c, first), { id, side: 'a', first, seg });
}
export function accept(seg: Seg): Promise<boolean> {
  const p = useSocial.getState().snap?.pair;
  if (!p || p.mine) return Promise.resolve(false);
  return open(() => pairTicket('yes', p.id), { id: p.id, side: 'b', first: !p.first, seg });
}
export function decline(): void {
  const { snap } = useSocial.getState();
  if (!snap?.pair) return;
  const { id } = snap.pair;
  useSocial.setState({ snap: { ...snap, pair: null } });
  void pairNo(id).then(() => say('اعتذرت عن الطلب'), () => say('تعذّر إرسال اعتذارك. ينتهي الطلب وحده بعد دقائق.'));
}
/** My own passage, before it began or while I do not recite. */
export function setMine(seg: Seg): void {
  const { now } = get();
  if (!now) return;
  const s = now.s && M.choose(now.s, now.side, seg);
  change({ seg, s });
  if (s) tell({ t: 'seg', a: seg[0], b: seg[1] });
}

// ── The coordinator ──
function dial(note: string): void {
  const { now } = get();
  if (!now) return;
  hang();
  const ws = new WebSocket(now.ws);
  sock = ws;
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', note }));
  ws.onmessage = (e) => {
    if (sock !== ws) return;
    try {
      void heard(JSON.parse(String(e.data)) as Word);
    } catch {
      /* not ours */
    }
  };
  ws.onclose = (e) => {
    if (sock !== ws) return;
    sock = null;
    set({ net: false });
    if (e.code === 4002) {
      void over();
      say('فُتحت جلستك على هاتف آخر');
    } else if (e.code === 4003) void renew();
    else later();
  };
}
function hang(): void {
  T.clearTimeout(again);
  again = undefined;
  const old = sock;
  sock = null;
  if (old) old.onclose = old.onmessage = old.onopen = null;
  try {
    old?.close();
  } catch {
    /* closed */
  }
}
function later(): void {
  const { now, phase } = get();
  // Waiting with the app closed: the notification calls back, and the place is kept.
  if (!now || again !== undefined || (phase !== 'live' && !front())) return;
  again = T.setTimeout(() => {
    again = undefined;
    redial();
  }, BACK[Math.min(tries++, BACK.length - 1)]);
}
function redial(): void {
  const { now } = get();
  if (!now || sock) return;
  T.clearTimeout(again);
  again = undefined;
  if (now.resume) dial(now.resume);
  else void renew();
}
/** What we held is no longer good: our server gives another, if the session is still there. */
let renewing = false;
async function renew(): Promise<void> {
  const { now } = get();
  if (!now || renewing) return;
  renewing = true;
  try {
    const r = await pairTicket('again', now.id);
    if (get().now?.id !== now.id) return;
    if ('ticket' in r) dial(r.ticket);
    else await ended({ why: now.live ? 'conn' : 'late', me: false, sec: 0, receipt: '', msg: '' });
  } catch (e) {
    if (get().now?.id === now.id) {
      if (e instanceof HifzRefused) await ended({ why: 'off', me: false, sec: 0, receipt: '', msg: '' });
      else later();
    }
  } finally {
    renewing = false;
  }
}
const tellServer = (m: object): boolean => {
  if (!sock || sock.readyState !== 1) return false;
  sock.send(JSON.stringify(m));
  return true;
};

type End = { why: string; me: boolean; sec: number; receipt: string; msg: string };
type Word =
  | { t: 'hi'; id: string; resume: string }
  | ({ t: 'st'; id: string } & Line)
  | { t: 'call'; id: string }
  | { t: 'go'; id: string; url: string; token: string; left: number; bitrate: number }
  | { t: 'kill'; in: number }
  | ({ t: 'end'; id: string } & End);
async function heard(m: Word): Promise<void> {
  const { now } = get();
  if (!now || ('id' in m && m.id !== now.id)) return;
  if (m.t === 'hi') {
    tries = 0;
    set({ net: true });
    change({ resume: m.resume });
    // A room that was lost while the coordinator was away: `go` comes by itself.
  } else if (m.t === 'st') {
    set({ line: { st: m.st, why: m.why, pos: m.pos, mate: m.mate, told: m.told, msg: m.msg } });
    if (m.st !== 'call') calling = false;
  } else if (m.t === 'call') {
    calling = true;
    await answer();
  } else if (m.t === 'go') {
    markQuran(QU.PAIR);
    await go(m);
  }
  else if (m.t === 'kill') set({ banner: { k: 'kill' } });
  else if (m.t === 'end') await ended(m);
}
/** The turn came: only with the app in front may the microphone be taken. */
async function answer(): Promise<void> {
  if (!calling || !front()) return;
  calling = false;
  if (audioInTheWayOf('pair').includes('live') && !(await sure('حان دوركما للتسميع', 'أنت الآن في درس مباشر. هل تغادره وتبدأ التسميع؟', 'أبدأ التسميع', 'أبقى في الدرس'))) return cancel();
  await takeAudio('pair');
  tellServer({ t: 'yes' });
}
const sure = (title: string, text: string, yes: string, no: string): Promise<boolean> =>
  new Promise((done) => Alert.alert(title, text, [{ text: no, style: 'cancel', onPress: () => done(false) }, { text: yes, onPress: () => done(true) }], { cancelable: false }));

// ── The session ──
async function go(m: Extract<Word, { t: 'go' }>): Promise<void> {
  const { now, phase } = get();
  if (!now || joining || (phase === 'live' && get().room !== 'out')) return;
  joining = true;
  const until = Date.now() + m.left;
  if (phase !== 'live') {
    const first = now.first ? now.side : M.other(now.side);
    // The companion's passage comes with the first meeting; until then it is not shown.
    change({ live: true, until, from: now.from || Date.now(), s: now.s ?? M.begin(first, { a: now.seg, b: now.seg }) });
    set({ phase: 'live', room: 'out', here: false, lost: Date.now() });
    await takeAudio('pair');
    ring();
    beat = T.setInterval(every5, 5000);
    if (!shown) say(`بدأ التسميع مع ${firstName(now.name)}`, 'ادخل', () => router.push('/(student)/hifz/live' as never));
  } else change({ until });
  try {
    await voice.enter(m.url, m.token, m.bitrate, sink);
  } catch (e) {
    console.warn('hifz: pair voice', e instanceof Error ? e.message : '');
    sink.room('out');
  } finally {
    joining = false;
  }
}
function ring(): void {
  const { now } = get();
  if (!now || !front()) return;
  try {
    startLiveForeground({ title: `التسميع مع ${now.name}`, text: 'الجلسة قائمة', url: 'riwaqalilm:///hifz/live', withMic: true });
    offLeave ??= onLiveForegroundLeave(() => void leaveLive());
  } catch {
    /* it still plays while the app is in front */
  }
}
const sink: voice.VoiceSink = {
  room: (room) => {
    if (get().phase !== 'live') return;
    set({ room, ...(room === 'in' ? {} : { here: false, hisMic: false }) });
    count();
  },
  mate: (here) => {
    const was = get().here;
    if (get().phase !== 'live') return;
    set({ here });
    count();
    if (here && !was) void greet(false);
  },
  hisMic: (hisMic) => void (get().hisMic !== hisMic && set({ hisMic })),
  mic: (mic) => void (get().mic !== mic && set({ mic })),
  msg: (raw) => void listen(raw),
};
/** From when one of the two is away; null: both here. */
function count(): void {
  const { room, here, lost } = get();
  const ok = room === 'in' && here;
  if (ok !== (lost === null)) set({ lost: ok ? null : Date.now(), ...(ok ? {} : { banner: null }) });
}
function every5(): void {
  const { phase, now, room, lost, net } = get();
  if (phase !== 'live' || !now) return;
  if (room === 'out' && !joining) tellServer({ t: 'join' });
  if (++beats % 4 === 0 && room === 'in') void voice.quality().then((q) => q && tellServer({ t: 'q', ...q }));
  if (net) return;
  // The coordinator decides the end; with no way to it, this phone does not wait for ever.
  if (Date.now() > now.until + 30_000) void ended({ why: 'time', me: false, sec: 0, receipt: '', msg: '' });
  else if (room !== 'in' && lost && Date.now() - lost > DROP_MS + 15_000) void ended({ why: 'conn', me: true, sec: 0, receipt: '', msg: '' });
}

// ── Between the two ──
const tell = (m: Msg): void => voice.tell(M.pack(m));
let print: string | null = null;
/** Which text this phone shows: two that differ would speak of different words. */
async function fingerprint(): Promise<string> {
  if (print) return print;
  const { loadQuranText } = await import('@/mushaf/text');
  let h = 0x811c9dc5;
  for (const line of await loadQuranText()) for (let i = 0; i < line.length; i += 7) h = Math.imul(h ^ line.charCodeAt(i), 0x01000193) >>> 0;
  return (print = h.toString(36));
}
async function greet(re: boolean): Promise<void> {
  const fp = await fingerprint().catch(() => '');
  const { now } = get();
  if (!now?.s) return;
  tell({ t: 'hi', fp, s: M.hiOf(now.s), ...(re ? { re: true as const } : {}) });
  for (const L of M.inParts(now.s.marks.filter((m) => m.by === now.side))) tell({ t: 'marks', L });
}
export const onGo = new Set<(g: number) => void>();
export const onHint = new Set<(g: number) => void>();
async function listen(raw: string): Promise<void> {
  const { now } = get();
  if (!now?.s) return;
  const m = M.unpack(raw, now.side);
  if (m === 'old') return set({ banner: { k: 'old' } });
  if (!m) return;
  if (m.t === 'hi') {
    if (!m.re) void greet(true);
    const fp = await fingerprint().catch(() => '');
    if (fp && m.fp && fp !== m.fp) set({ banner: { k: 'old' } });
  }
  const at = get().now;
  if (!at?.s) return;
  const r = M.hear(at.s, at.side, m);
  if (r.s !== at.s || (m.t === 'hi' && !at.met)) change({ s: r.s, ...(m.t === 'hi' ? { met: true } : {}) });
  r.send?.forEach(tell);
  if (r.swapped) swapped();
  else if (r.go || (m.t === 'hi' && r.s.role !== at.side)) onGo.forEach((f) => f(r.s.g));
  if (r.hint !== undefined) onHint.forEach((f) => f(r.hint!));
  if (r.help) set({ banner: { k: 'help' } });
  if (r.refused) say(`${firstName(at.name)}: لاحقًا`);
}
function act(f: (s: Shared, me: Side) => Shared): Shared | null {
  const { now } = get();
  if (!now?.s) return null;
  const s = f(now.s, now.side);
  if (s !== now.s) change({ s });
  return s;
}
/** The one reciting is at `g`; `go`: the companion's page follows. */
export function reach(g: number, go = false): void {
  const s = act((x, me) => (x.role === me ? M.move(x, g) : x));
  if (s && get().now!.side === s.role) tell({ t: 'pos', g: s.g, turn: s.turn, ...(go ? { go: true as const } : {}) });
}
export function mark(x: { g: number; i?: number }): void {
  made((s, me) => M.toggle(s, me, x, newId()));
}
export function note(g: number, text: string): void {
  if (made((s, me) => M.write(s, me, g, text, newId()))) say('تظهر لرفيقك بعد الجلسة');
}
function made(f: (s: Shared, me: Side) => { s: Shared; m: PMark } | null): boolean {
  const { now } = get();
  if (!now?.s) return false;
  const r = f(now.s, now.side);
  if (!r) {
    if (now.s.marks.length >= M.MAX_MARKS) say('بلغت العلامات حدّها في هذه الجلسة');
    return false;
  }
  change({ s: r.s });
  tell({ t: 'marks', L: [r.m] });
  return true;
}
export function hint(g?: number): void {
  const { now } = get();
  if (!now?.s) return;
  tell({ t: 'hint', turn: now.s.turn, ...(g === undefined ? {} : { g }) });
  set({ banner: null });
  say(g === undefined ? 'أرسلت تلميحًا' : 'أرسلت أول الآية تلميحًا');
}
export function help(): void {
  const { now } = get();
  if (!now?.s) return;
  tell({ t: 'help', turn: now.s.turn });
  say('طلبت تلميحًا');
}
export function trade(what: 'ask' | 'ok' | 'nah'): void {
  const { now } = get();
  if (!now?.s) return;
  const { turn } = now.s;
  if (what === 'ok') {
    if (now.s.ask !== M.other(now.side)) return;
    change({ s: M.swap(now.s) });
    swapped();
  } else change({ s: { ...now.s, ask: what === 'ask' ? now.side : null } });
  tell({ t: what, turn });
}
function swapped(): void {
  const { now } = get();
  if (!now?.s) return;
  const me = now.s.role === now.side;
  set({ banner: null });
  if (shown || !me) void openMic(me);
  say(me ? 'دورك الآن' : `الآن يسمّع ${firstName(now.name)}. أُغلق ميكروفونك.`);
  onGo.forEach((f) => f(now.s!.g));
}
export async function openMic(on: boolean): Promise<void> {
  try {
    await voice.mic(on);
  } catch (e) {
    console.warn('hifz: pair mic', e instanceof Error ? e.message : '');
    if (on) say('تعذّر فتح الميكروفون. المسه مرة أخرى.');
  }
}
/** The session's screen came to the front, or left it. */
export function onScreen(yes: boolean): void {
  const first = yes && !shown;
  shown = yes;
  const { now, phase, mic } = get();
  if (first && phase === 'live' && now && meOf(now) === 'me' && !mic) void openMic(true);
}
export const closeBanner = (): void => set({ banner: null });
export const showHint = (g: number): void => set({ banner: { k: 'hint', g, at: Date.now() } });

// ── Its end ──
/** Before it began. */
export function cancel(): void {
  const { now } = get();
  if (!now) return void set({ phase: 'none' });
  if (!tellServer({ t: 'bye' })) void pairOff(now.id).catch(() => {});
  void over();
}
export async function leaveLive(): Promise<void> {
  const { now } = get();
  if (!now) return;
  if (tellServer({ t: 'bye' })) {
    // The coordinator's word carries the receipt. It is quick, or it is not waited for.
    await new Promise<void>((done) => {
      const t = T.setTimeout(() => { off(); done(); }, 4000);
      const off = usePair.subscribe((x) => {
        if (x.now?.id === now.id) return;
        T.clearTimeout(t);
        off();
        done();
      });
    });
  }
  if (get().now?.id === now.id) await ended({ why: 'left', me: true, sec: 0, receipt: '', msg: '' });
}
const SAYS: Record<string, string> = {
  cancel: 'أُلغي طلب التسميع',
  declined: 'اعتذر رفيقك الآن. اقترح موعدًا إن شئت.',
  late: 'انتهت مهلة الطلب دون رد. اقترح موعدًا إن شئت.',
  away: 'حان الدور ولم يكن أحدكما حاضرًا، فأُلغي الطلب.',
  long: 'مضت ثلاثون دقيقة في الانتظار. نعتذر، واقترحا موعدًا آخر.',
  full: 'عدد المنتظرين كبير الآن. نعتذر، وحاولا لاحقًا.',
  off: OFF,
  other: 'لك جلسة تسميع أخرى قائمة',
  none: 'لم يكتمل دخولكما، فانتهت الجلسة.',
  one: 'لم يكتمل دخولكما، فانتهت الجلسة.',
  time: 'انتهى وقت الجلسة.',
  conn: 'انقطع الاتصال، فانتهت الجلسة.',
  admin: 'أوقفت الإدارة الجلسات مؤقتًا. نعتذر.',
};
const REAL: readonly string[] = ['left', 'time', 'conn', 'admin'];
async function ended(m: End): Promise<void> {
  const { now } = get();
  if (!now) return;
  if (m.receipt) {
    receipts = [...receipts, m.receipt];
    await keepNote('pair_receipts', JSON.stringify(receipts)).catch(() => {});
  }
  if (now.live && now.met && now.s && REAL.includes(m.why)) {
    const sec = m.sec || Math.max(0, Math.round((Math.min(Date.now(), now.until) - now.from) / 1000));
    const sum = summaryOf(now.s, now.side, { id: now.id, name: now.name, d: dayOf(new Date(now.from)), at: now.from, sec, why: m.why as Why, me: m.me });
    set({ sum });
    await keepNote('pair_sum', JSON.stringify(sum)).catch(() => {});
    if (!shown) say('انتهت جلستك مع رفيقك. ملخصها محفوظ.');
  } else if (m.why === 'left') say(m.me ? 'أنهيت الجلسة' : `غادر ${firstName(now.name)} الجلسة`);
  else if (!(m.why === 'cancel' && m.me)) say((m.why === 'off' && m.msg) || SAYS[m.why] || 'تعذّرت الجلسة. حاولا مرة أخرى.');
  await over();
  void flushReceipts().then(() => refreshSocial(true));
}
async function over(): Promise<void> {
  hang();
  T.clearInterval(beat);
  beat = undefined;
  calling = false;
  tries = 0;
  const was = get().phase;
  set({ ...NONE, sum: get().sum });
  keep();
  if (was === 'live') await quiet();
}
async function quiet(): Promise<void> {
  offLeave?.();
  offLeave = null;
  stopLiveForeground();
  await voice.leave();
}
async function flushReceipts(): Promise<void> {
  for (const r of [...receipts]) {
    try {
      await pairFinish(r);
    } catch (e) {
      if (!(e instanceof HifzRefused)) return;
    }
    receipts = receipts.filter((x) => x !== r);
    await keepNote('pair_receipts', JSON.stringify(receipts)).catch(() => {});
  }
}
/** Saved or thrown away. */
export function sumDone(): void {
  set({ sum: null });
  void keepNote('pair_sum', 'null').catch(() => {});
}
export function keepSum(sum: Summary): void {
  set({ sum });
  void keepNote('pair_sum', JSON.stringify(sum)).catch(() => {});
}

// ── Its life ──
registerAudioOwner('pair', {
  isActive: () => get().phase === 'live',
  stop: () => leaveLive(),
  ask: (kind) => sure('أنت في جلسة تسميع', kind === 'live' ? 'دخول الدرس ينهي جلستك مع رفيقك. ملخصها محفوظ.' : 'تشغيل الدرس ينهي جلستك مع رفيقك. ملخصها محفوظ.', 'أنهِ الجلسة', 'أكمل التسميع'),
});
export function stopPair(): void {
  if (!who) return;
  who = null;
  stops.forEach((f) => f());
  stops = [];
  receipts = [];
  hang();
  T.clearInterval(beat);
  const was = get().phase;
  set(NONE);
  if (was === 'live') void quiet();
}
export async function startPair(uid: string): Promise<void> {
  if (!canPair || who === uid) return;
  stopPair();
  who = uid;
  const read = async <X,>(k: string): Promise<X | null> => JSON.parse((await readNote(k).catch(() => null)) ?? 'null') as X | null;
  const [now, sum, owed] = [await read<Kept>('pair'), await read<Summary>('pair_sum'), await read<string[]>('pair_receipts')];
  if (who !== uid || useHifz.getState().uid !== uid) return;
  receipts = owed ?? [];
  set({ sum });
  stops = [
    onReconnect(() => { redial(); void flushReceipts(); }),
    (() => {
      const sub = AppState.addEventListener('change', (x) => {
        const { phase } = get();
        if (x === 'active') {
          if (phase !== 'none') redial();
          void answer();
        } else if (x === 'background' && phase === 'wait') {
          // The place is kept, and a notification calls when the turn comes.
          hang();
          calling = false;
          set({ net: false });
        }
      });
      return () => sub.remove();
    })(),
  ];
  if (now && Date.now() - now.at < KEEP_MS && get().phase === 'none') {
    if (now.live && now.until < Date.now()) {
      set({ now });
      await ended({ why: 'time', me: false, sec: 0, receipt: '', msg: '' });
    } else {
      // `go` follows by itself when the session is still on.
      set({ phase: 'wait', now });
      redial();
    }
  }
  void flushReceipts();
}
export const passageOf = (now: Kept, w: 'me' | 'him'): string => {
  const g = now.s?.seg[w === 'me' ? now.side : M.other(now.side)] ?? now.seg;
  return passage(g[0], g[1]);
};
