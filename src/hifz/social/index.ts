/**
 * «معًا» on this phone: the last thing the server said, and what waits to be
 * sent (TRD 6.4). Optional from end to end: nothing here touches the student's
 * portion, map or record. One call carries it all, after an exchange that had
 * something to send, when a screen of «معًا» opens, and with each action.
 */
import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

import { HifzRefused, hifzSocial } from '@/api/hifz';
import { onReconnect } from '@/lib/connectivity';

import { newId } from '../engine/events';
import { planWeekdays } from '../engine/metrics';
import { eventsOn } from '../model/day';
import { hasWard } from '../model/wird';
import { keepNote, readNote, say, useHifz, withDb, type HifzStore } from '../store';
import { syncNow, useHifzSync } from '../sync';
import type { Act, Op, Social, SocialReply, WardSt, Why } from './types';

export const TIMEOUT_MS = 20_000;
const FRESH_MS = 10_000;
type Waiting = Act & { exp: number };
type State = {
  /** null: never heard from the server on this phone. */
  snap: Social | null;
  at: number | null;
  state: 'off' | 'idle' | 'busy' | 'failed';
  waiting: Waiting[];
};
const NONE: State = { snap: null, at: null, state: 'off', waiting: [] };
export const useSocial = create<State>(() => NONE);
const { getState: get, setState: set } = useSocial;

let who: string | null = null;
let stops: (() => void)[] = [];
let chain: Promise<unknown> = Promise.resolve();

// ── What the phone says of itself ──
export function wardOf(h: Pick<HifzStore, 'events' | 'day' | 'st' | 'plan'>): WardSt {
  // An exam is not a day's portion, nor a part of one.
  if (!eventsOn(h.events, h.day).some((e) => !e.exam && e.kind !== 'quiz')) return 0;
  return hasWard(h.st, h.day) && !h.plan.items.length ? 2 : 1;
}
export const weekdaysOf = (h: Pick<HifzStore, 'st' | 'prefs'>): number[] => planWeekdays(h.st, h.prefs.cwd);

// ── Keeping ──
const push = (a: Waiting) =>
  withDb((db) => db.run('insert or replace into shared_out (id, kind, body, expires_at, created_at) values (?, ?, ?, ?, ?)', [a.id, a.op, JSON.stringify(a), a.exp, Date.now()]));
const drop = async (ids: string[]) => {
  set((s) => ({ waiting: s.waiting.filter((a) => !ids.includes(a.id)) }));
  for (const id of ids) await withDb((db) => db.run('delete from shared_out where id = ?', [id]));
};

// ── The call ──
async function call(acts: Act[]): Promise<SocialReply> {
  const h = useHifz.getState();
  const stop = new AbortController();
  let t: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => {
    t = setTimeout(() => {
      stop.abort();
      no(new Error('hifz: timed out'));
    }, TIMEOUT_MS);
  });
  return Promise.race([hifzSocial({ day: h.day, st: wardOf(h), wd: weekdaysOf(h), acts }, stop.signal), late]).finally(() => clearTimeout(t));
}
/** One round: what waits goes out, what is so comes in. Answers why each action was refused (null: done), or null when the server was not reached. */
async function round(extra: Act[] = []): Promise<Map<string, Why | null> | null> {
  const mine = who;
  if (!mine || useHifz.getState().uid !== mine || useHifz.getState().status !== 'ready') return null;
  const now = Date.now();
  const old = get().waiting.filter((a) => a.exp < now);
  if (old.length) {
    await drop(old.map((a) => a.id));
    say(old.length === 1 ? 'انتهت مهلة شيء لم يُرسل إلى رفيقك' : 'انتهت مهلة أشياء لم تُرسل إلى رفيقك');
  }
  if (!onlineManager.isOnline()) return null;
  const out = get().waiting.slice(0, 40);
  set({ state: 'busy' });
  try {
    const { done, ...snap } = await call([...out.map(({ exp: _, ...a }) => a as Act), ...extra]);
    if (who !== mine) return null;
    const at = Date.now();
    set({ snap, at, state: 'idle' });
    const why = new Map(done);
    await drop(out.filter((a) => why.has(a.id)).map((a) => a.id));
    await keepNote('social', JSON.stringify({ snap, at }));
    return why;
  } catch (e) {
    if (who === mine) set({ state: 'failed' });
    if (!(e instanceof HifzRefused)) console.warn('hifz: social', e instanceof Error ? e.message : '');
    return null;
  }
}
const queued = <T>(f: () => Promise<T>): Promise<T> => {
  const p = chain.then(f, f);
  chain = p.catch(() => {});
  return p;
};
/** Ask again, unless it was just asked. What the student did goes up first: the server counts from it. */
export async function refreshSocial(force = false, fresh = FRESH_MS): Promise<void> {
  if (!who || (!force && !get().waiting.length && Date.now() - (get().at ?? 0) <= fresh)) return;
  if (useHifzSync.getState().pending) await syncNow();
  await queued(async () => {
    if (force || get().waiting.length || Date.now() - (get().at ?? 0) > fresh) await round();
  });
}

const SAYS: Record<Why, string> = {
  gone: 'لم يعد هذا متاحًا',
  self: 'لك رفيق قرآن الآن. أنهِ الرفقة أولًا لتبدأ غيرها.',
  taken: 'له رفيق قرآن الآن',
  no: 'لا يمكن إرسال هذه الدعوة',
  limit: 'يكفي هذا اليوم',
  many: 'بلغت الحد المسموح',
  words: 'أعد صياغة الكلمة، ففيها ما لا يليق',
  bad: 'تعذّر هذا الطلب',
};
const LIMIT: Partial<Record<Op, string>> = {
  rem: 'ذكّرته اليوم. يكفي مرة واحدة',
  msg: 'أرسلت ثلاث رسائل اليوم، وهذا هو الحد',
  invite: 'اعتذر عن دعوتك قريبًا. تدعوه بعد أسبوع إن شئت',
};
const MANY: Partial<Record<Op, string>> = {
  invite: 'لك دعوات كثيرة تنتظر الرد. ألغِ بعضها أولًا',
  goal: 'ثلاثة أهداف مشتركة تكفي الآن',
};
/**
 * Do something towards another. `days`: how long it may wait for a connection
 * (0: the rest of today); left out, it happens now or not at all.
 * Answers whether it was done or will be.
 */
export async function doSocial(op: Op, body: Record<string, unknown> = {}, o: { ok?: string; days?: number } = {}): Promise<boolean> {
  const a: Act = { id: newId(), op, ...body };
  const reached = await queued(() => round([a]));
  if (reached) {
    const why = reached.get(a.id) ?? null;
    if (why) say((why === 'limit' && LIMIT[op]) || (why === 'many' && MANY[op]) || SAYS[why]);
    else if (o.ok) say(o.ok);
    return !why;
  }
  if (o.days === undefined || !who) {
    say('يحتاج هذا إلى اتصال بالإنترنت');
    return false;
  }
  const end = new Date();
  end.setHours(23, 59, 59, 0);
  const w = { ...a, exp: end.getTime() + o.days * 864e5 } as Waiting;
  set((s) => ({ waiting: [...s.waiting, w] }));
  await push(w).catch(() => {});
  say('محفوظ، ويُرسل عند عودة الاتصال');
  return true;
}

// ── Its life ──
export function stopSocial(): void {
  who = null;
  stops.forEach((f) => f());
  stops = [];
  set(NONE);
}
/** The open file's account, when it is registered and «معًا» is on for it. */
export async function startSocial(uid: string): Promise<void> {
  if (who === uid) return;
  stopSocial();
  who = uid;
  const saved = await readNote('social').catch(() => null);
  const rows: { body: string }[] = [];
  await withDb(async (db) => void rows.push(...(await db.all<{ body: string }>('select body from shared_out order by created_at')))).catch(() => {});
  if (who !== uid) return;
  set({ ...(saved ? (JSON.parse(saved) as { snap: Social; at: number }) : {}), state: 'idle', waiting: rows.map((r) => JSON.parse(r.body) as Waiting) });
  const matters = () => !!(get().snap?.mate || get().snap?.cmp || get().waiting.length);
  stops = [
    // Something was sent up: the companion's view and the comparison follow it.
    useHifzSync.subscribe((s, was) => void (was.state === 'busy' && s.state === 'idle' && matters() && queued(() => round()))),
    onReconnect(() => void (get().waiting.length && queued(() => round()))),
  ];
  await refreshSocial();
}
