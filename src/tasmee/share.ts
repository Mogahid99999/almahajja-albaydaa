/**
 * Improvement reports: what the app heard, written, and where it stopped — for the
 * administration, to find the app's own mistakes. Only from a student who agreed to it, or who
 * pressed «أرسل البلاغ» on one complaint. No sound, no name, no account: a random number of the
 * install stands for the phone. Usage figures are another thing (usage.ts).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { sendTasmeeShare, type ComplaintWhy, type ShareRow } from '@/api/tasmeeAi';
import { today } from '@/quran/usage';

import { remoteNow, thisPhone } from './remote';
import { uuid } from './uuid';

const KEY = 'tasmee-share';
/** Reports waiting for a connection; past this the oldest go. */
const KEEP = 60;
const MOST = 110_000;
/** Closed without an answer this many times: not asked again. */
export const ASKS = 3;

type Kept = { answer: 'yes' | 'no' | null; inst: string; seen: number };
export const useShare = create<Kept & { loaded: boolean }>(() => ({ answer: null, inst: '', seen: 0, loaded: false }));
let loading: Promise<void> | null = null;
export function loadShare(): Promise<void> {
  loading ??= AsyncStorage.getItem(KEY)
    .then((t) => (t ? (JSON.parse(t) as Partial<Kept>) : {}))
    .catch((): Partial<Kept> => ({}))
    .then(async (k) => {
      const inst = typeof k.inst === 'string' && k.inst ? k.inst : uuid();
      useShare.setState({ answer: k.answer === 'yes' || k.answer === 'no' ? k.answer : null, inst, seen: Number(k.seen) || 0, loaded: true });
      if (!k.inst) await keep();
    });
  return loading;
}
const keep = () => {
  const { answer, inst, seen } = useShare.getState();
  return AsyncStorage.setItem(KEY, JSON.stringify({ answer, inst, seen })).catch(() => {});
};
/** He chose. Withdrawing also forgets what had not been sent yet. */
export async function answerShare(yes: boolean): Promise<void> {
  await loadShare();
  useShare.setState({ answer: yes ? 'yes' : 'no' });
  await keep();
  if (!yes) forgetUnsent();
}
export async function closedShare(): Promise<void> {
  await loadShare();
  useShare.setState((s) => ({ seen: s.seen + 1 }));
  await keep();
}

const VOWEL: Record<string, string> = { a: '\u064E', i: '\u0650', u: '\u064F', aa: '\u064Eا', ii: '\u0650ي', uu: '\u064Fو' };
/** Pure: the sounds as heard, in Arabic letters with their vowels («وَلَاءِكَ»). */
export const spell = (names: readonly string[]): string => names.map((n) => VOWEL[n] ?? (n === 'ں' ? 'ن' : n)).join('');

/** Sounds as [id, ms since the one before, ms it lasted], one after another in one list. */
export function pack(tok: readonly { id: number; firstMs: number; lastMs: number }[]): number[] {
  let at = 0;
  return tok.flatMap((t) => {
    const x = [t.id, t.firstMs - at, t.lastMs - t.firstMs];
    at = t.firstMs;
    return x;
  });
}

export type StopSeen = { k: number; ms: number; tries: number; heard: string; how: 'read' | 'voiced' | 'peeked' | 'disputed' | 'left' };
export type TakeFacts = {
  a: number; b: number; ayat: number; words: number; stops: number; late?: number;
  /** What goes in the report beside its columns. */
  x: Record<string, unknown>;
};
/** The take just ended, for a complaint about it: with its id when it was itself reported. */
let last: { facts: TakeFacts; cid: string | null } | null = null;

/** Android's API level, or the iPhone's system version (its whole number). */
const osOf = (D: { platformApiLevel: number | null; osVersion: string | null } | null): number => Number(D?.platformApiLevel) || Math.floor(parseFloat(D?.osVersion ?? '')) || 0;
const row = (kind: ShareRow['kind'], f: Omit<TakeFacts, 'x'>, x: Record<string, unknown>): ShareRow => {
  const p = thisPhone();
  const D = (() => { try { return require('expo-device') as typeof import('expo-device'); } catch { return null; } })();
  return {
    cid: uuid(), inst: useShare.getState().inst, kind, day: today(), model: p.model, os: osOf(D), ram: p.ram ?? 0, app: p.app ?? '', cfg: remoteNow().id,
    ...(f.late === undefined ? null : { late: Math.round(f.late) }), a: f.a, b: f.b, ayat: f.ayat, words: f.words, stops: f.stops, x,
  };
};
const may = () => remoteNow().collect && useShare.getState().answer === 'yes';

/** A take ended. Remembered for a complaint; sent only when he shares, with a complaint for every stop he said was wrong. */
export async function shareTake(facts: TakeFacts, wrong: readonly NonNullable<Complaint['at']>[] = []): Promise<void> {
  await loadShare();
  last = { facts, cid: null };
  if (!may()) return;
  const r = row(1, facts, facts.x);
  last.cid = r.cid;
  put(r);
  for (const at of wrong) put(complaint({ why: 'right', at }, facts, r.cid));
  await flushShare();
}
/** Listening could not start or broke off. */
export async function shareFail(a: number, b: number, why: string): Promise<void> {
  await loadShare();
  if (!may()) return;
  put(row(3, { a, b, ayat: 0, words: 0, stops: 0 }, { said: why.slice(0, 300) }));
  await flushShare();
}
/**
 * The app failed (crash.ts). Written at once, since the app may be about to end; it is sent with the
 * others, at the next opening if need be.
 */
export function shareCrash(a: number, b: number, x: Record<string, unknown>): void {
  if (!useShare.getState().loaded || !may()) return;
  put({ ...row(3, { a, b, ayat: 0, words: 0, stops: 0 }, x), why: 'crash' });
}
export type Complaint = { why: ComplaintWhy; /** The word, when it is about one. */ at?: { g: number; w: number; word: string; heard?: string }; text?: string };
/** Can a complaint be taken now: there is a take to speak of, and the administration takes reports. */
export const canComplain = (): boolean => remoteNow().collect && last !== null;
/**
 * He pressed «أرسل»: this one goes, whatever he answered about sharing. When the take itself
 * was not reported, what was heard in it goes with the complaint — the sheet says so.
 */
export async function complain(c: Complaint): Promise<void> {
  await loadShare();
  if (!last) return;
  put(complaint(c, last.facts, last.cid));
  await flushShare();
}
const complaint = (c: Complaint, facts: TakeFacts, cid: string | null): ShareRow => ({
  ...row(2, facts, { ...(cid ? { take: cid } : { of: facts.x }), ...(c.at?.heard ? { heard: c.at.heard } : null), ...(c.text?.trim() ? { said: c.text.trim().slice(0, 300) } : null) }),
  why: c.why, ...(c.at ? { g: c.at.g, w: c.at.w, word: c.at.word.slice(0, 60) } : null),
});

// ── Waiting on the phone ────────────────────────────────────────────────────
type Fs = typeof import('expo-file-system');
const fs = (): Fs => require('expo-file-system') as Fs;
const dir = () => new (fs().Directory)(fs().Paths.document, 'tasmee-share');
const waiting = () => {
  const d = dir();
  if (!d.exists) return [];
  const { File } = fs();
  return d.list().filter((f): f is InstanceType<Fs['File']> => f instanceof File && f.name.endsWith('.json')).sort((p, q) => (p.name < q.name ? -1 : 1));
};
let n = 0;
function put(r: ShareRow): void {
  try {
    let t = JSON.stringify(r);
    // Longer than the server takes: the sounds are left out, the rest is still of use.
    if (t.length > MOST) t = JSON.stringify({ ...r, x: { ...r.x, t: undefined, m: undefined, of: undefined, cut: true } });
    if (t.length > MOST) return;
    const d = dir();
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    // The kind is in the name: what he agreed to one by one (2) stays when sharing is withdrawn.
    const f = new (fs().File)(d, `${Date.now()}-${String(n++).padStart(4, '0')}-${r.kind}.json`);
    f.create();
    f.write(t);
  } catch {
    // A report that cannot be written is lost; the take is not.
  }
}
function forgetUnsent(): void {
  try {
    for (const f of waiting()) if (!f.name.endsWith('-2.json')) f.delete();
  } catch { /* nothing waits */ }
}
let busy: Promise<void> | null = null;
/** Sends what waits, oldest first. Never throws. */
export function flushShare(): Promise<void> {
  busy ??= (async () => {
    await loadShare();
    const files = waiting();
    for (const f of files.splice(0, Math.max(0, files.length - KEEP))) f.delete();
    for (const f of files) {
      let r: ShareRow;
      try {
        r = JSON.parse(await f.text()) as ShareRow;
      } catch {
        if (f.exists) f.delete();
        continue;
      }
      // Withdrawn while this one waited.
      if (r.kind !== 2 && useShare.getState().answer !== 'yes') continue;
      try {
        await sendTasmeeShare(r);
        if (f.exists) f.delete();
      } catch (e) {
        // The server answered and refused this one: the others are not held back by it.
        if (typeof (e as { code?: unknown } | null)?.code === 'string' && (e as { code: string }).code) continue;
        throw e;
      }
    }
  })().catch(() => {}).finally(() => { busy = null; });
  return busy;
}
/** Tests only. */
export const resetShare = (): void => {
  loading = null;
  busy = null;
  last = null;
  useShare.setState({ answer: null, inst: '', seen: 0, loaded: false });
};
