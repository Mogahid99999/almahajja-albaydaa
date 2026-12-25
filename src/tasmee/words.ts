/**
 * The recordings of single words, on our own server and on the phone. A pack per page of the
 * mushaf holds the words of the ayat that begin on that page (scripts/hifz/words/README.md):
 *   document/tasmee-words/index.json        sizes and checksums of the packs
 *   document/tasmee-words/<version>/p001.pack …
 *   document/tasmee-words/queue.json        what is still wanted
 *   cache/tasmee-word-clips/                single words cut for the player
 * A pack counts only once its checksum is the index's. What is on the phone works with no connection.
 */
import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

import { pageOf } from '@/hifz/engine/quran';
import { env } from '@/lib/env';

type Fs = typeof import('expo-file-system');
type FsFile = InstanceType<Fs['File']>;
type FsDir = InstanceType<Fs['Directory']>;
// Asked for by name: screens that only carry the session (and their tests) need not load the file system for it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = (): Fs => require('expo-file-system') as Fs;

const PAGES = 604;
const ROOM = 50 * 1048576;
const INDEX_MS = 10 * 60_000;
const LIVE_CHECK_MS = 2 * 60_000;
const CLIPS_MAX = 400;

/** Why a download is not moving: the student stopped it, a lecture is live, or what is missing. */
export type Why = 'stopped' | 'live' | 'offline' | 'nospace' | 'error';
export type Job = { left: number; total: number; why: Why | null };
export type WordsIndex = { version: string; bytes: number; pages: [number, string][] };
type Words = {
  index: WordsIndex | null;
  /** Pages whose pack is on the phone (0–603). */
  kept: ReadonlySet<number>;
  job: Job | null;
};
export const useWords = create<Words>(() => ({ index: null, kept: new Set<number>(), job: null }));
const { getState: get, setState: set } = useWords;

/** The app can say words only where it knows our server. */
export const canSay = (): boolean => !!env.hifzAudioUrl;

/** A word of the Quran: its ayah (0–6235) and its place among the ayah's recited words, from 1. */
export type Spot = { g: number; n: number };
/** Word k of a passage. Marks between words have no place, and the letters of an opening are one word. */
export function spotOf(words: readonly { g: number; w: number }[], k: number): Spot {
  const { g, w } = words[k];
  return { g, n: new Set(words.filter((x) => x.g === g && x.w < w).map((x) => x.w)).size + 1 };
}

export function readIndex(raw: unknown): WordsIndex | null {
  const x = raw as Partial<WordsIndex> | null;
  if (!x || typeof x.version !== 'string' || !/^\d+$/.test(x.version) || !Array.isArray(x.pages) || x.pages.length !== PAGES) return null;
  if (!x.pages.every((p) => Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'string')) return null;
  return { version: x.version, bytes: typeof x.bytes === 'number' ? x.bytes : x.pages.reduce((n, p) => n + p[0], 0), pages: x.pages };
}

// ── The server ──
/** The way that worked last is tried first. */
let way = 0;
class Refused extends Error {}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function fromServer<T>(path: string, get1: (url: string) => Promise<T>): Promise<T> {
  const ways = [env.hifzAudioUrl, env.hifzAudioAltUrl].filter((x): x is string => !!x);
  let last: unknown = new Error('no source');
  for (let i = 0; i < ways.length; i++) {
    const k = (way + i) % ways.length;
    // Busy (the server limits how many download together): wait a little, at random, and ask again.
    for (let n = 0; n < 2; n++) {
      try {
        const x = await get1(`${ways[k]}/words/${path}`);
        way = k;
        return x;
      } catch (e) {
        last = e;
        if (!onlineManager.isOnline()) throw e;
        if (n === 0) await wait(800 + Math.random() * 2500);
      }
    }
  }
  throw last;
}
const text = (url: string) => {
  const stop = new AbortController();
  const t = setTimeout(() => stop.abort(), 20_000);
  return fetch(url, { headers: { 'Cache-Control': 'no-cache' }, signal: stop.signal })
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.text();
    })
    .finally(() => clearTimeout(t));
};

// ── Places ──
const root = (): FsDir => new (fs().Directory)(fs().Paths.document, 'tasmee-words');
const packDir = (version: string): FsDir => new (fs().Directory)(root(), version);
const clipDir = (): FsDir => new (fs().Directory)(fs().Paths.cache, 'tasmee-word-clips');
const made = (d: FsDir): FsDir => {
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};
const file = (d: FsDir, name: string): FsFile => new (fs().File)(d, name);
const packName = (p: number) => `p${String(p + 1).padStart(3, '0')}.pack`;
const pageAt = (name: string) => (/^p\d{3}\.pack$/.test(name) ? Number(name.slice(1, 4)) - 1 : -1);
const list = (d: FsDir): FsFile[] => (d.exists ? d.list().filter((x): x is FsFile => x instanceof fs().File) : []);
const drop = (f: FsFile) => {
  try {
    if (f.exists) f.delete();
  } catch {
    /* Tried again the next time. */
  }
};
async function readJson(f: FsFile): Promise<unknown> {
  try {
    return f.exists ? JSON.parse(await f.text()) : null;
  } catch {
    return null;
  }
}
function writeText(dir: FsDir, name: string, s: string): void {
  const tmp = file(made(dir), `${name}.tmp`);
  drop(tmp);
  tmp.create();
  tmp.write(s);
  drop(file(dir, name));
  tmp.rename(name);
}

// ── The index ──
function countKept(): void {
  const x = get().index;
  const L = x ? list(packDir(x.version)).filter((f) => pageAt(f.name) >= 0 && f.size === x.pages[pageAt(f.name)][0]).map((f) => pageAt(f.name)) : [];
  set({ kept: new Set(L) });
}
let local: Promise<void> | null = null;
/** What the phone already has: read once. */
const fromPhone = (): Promise<void> =>
  (local ??= (async () => {
    // Before the packs, single words were fetched here one by one: they go.
    for (const f of list(root())) if (/\.(mp3|part)$/.test(f.name)) drop(f);
    const old = readIndex(await readJson(file(root(), 'index.json')));
    if (old) set({ index: old });
    countKept();
    await readQueue();
  })().catch(() => {}));

let asked = 0;
let opening: Promise<void> | null = null;
/** The phone's own index at once, then the server's, at most once in ten minutes. A download left unfinished goes on. */
export function openWords(): Promise<void> {
  if (!canSay()) return Promise.resolve();
  return (opening ??= (async () => {
    await fromPhone();
    if (Date.now() - asked > INDEX_MS && onlineManager.isOnline()) {
      try {
        const raw = await fromServer('index.json', text);
        const fresh = readIndex(JSON.parse(raw));
        if (fresh) {
          asked = Date.now();
          const old = get().index;
          // A corrected version: the packs of the one before are let go, and the words cut from them.
          if (old && old.version !== fresh.version) {
            const was = packDir(old.version);
            if (was.exists) was.delete();
            list(clipDir()).forEach(drop);
            heads.clear();
          }
          writeText(root(), 'index.json', raw);
          set({ index: fresh });
          countKept();
        }
      } catch {
        /* The old index stays. */
      }
    }
    void pump();
  })()
    .catch((e) => console.warn('words: open', e instanceof Error ? e.message : ''))
    .finally(() => {
      opening = null;
    }));
}

// ── Packs ──
const busy = new Map<number, Promise<FsFile>>();
/** The page's pack, from the phone or the server. */
async function packFile(p: number): Promise<FsFile> {
  await fromPhone();
  if (!get().index) await openWords();
  const x = get().index;
  if (!x) throw new Error('no index');
  const kept = file(packDir(x.version), packName(p));
  if (kept.exists && kept.size === x.pages[p][0]) return kept;
  const running = busy.get(p);
  if (running) return running;
  const work = bring(x, p).finally(() => busy.delete(p));
  busy.set(p, work);
  return work;
}
async function bring(x: WordsIndex, p: number): Promise<FsFile> {
  const [bytes, md5] = x.pages[p];
  const name = packName(p);
  const dest = file(made(packDir(x.version)), name);
  if (fs().Paths.availableDiskSpace < bytes + ROOM) throw new Refused('nospace');
  const tmp = file(made(root()), `${name}.part`);
  await fromServer(`${x.version}/${name}`, async (url) => {
    drop(tmp);
    await fs().File.downloadFileAsync(url, tmp, { idempotent: true });
    if (tmp.size !== bytes || tmp.info({ md5: true }).md5 !== md5) {
      drop(tmp);
      throw new Error('damaged');
    }
  });
  drop(dest);
  await tmp.move(dest);
  set((s) => ({ kept: new Set(s.kept).add(p) }));
  return dest;
}

// ── One word ──
type Head = { at: number; w: Record<string, [number, number]> };
const heads = new Map<string, Head>();
/** A pack begins with «MWP1», the length of its list, and the list: where each word lies after it. */
function headOf(pack: FsFile, key: string): Head {
  const had = heads.get(key);
  if (had) return had;
  const h = pack.open();
  try {
    h.offset = 0;
    const b = h.readBytes(8);
    if (b.length !== 8 || String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'MWP1') throw new Error('pack');
    const n = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
    const raw = h.readBytes(n);
    let s = '';
    for (let i = 0; i < raw.length; i += 4096) s += String.fromCharCode(...raw.subarray(i, i + 4096));
    const head: Head = { at: 8 + n, w: (JSON.parse(s) as { w: Head['w'] }).w };
    if (heads.size > 8) heads.clear();
    heads.set(key, head);
    return head;
  } finally {
    h.close();
  }
}
/** The word alone, as a file for the player. Throws when it is neither on the phone nor to be had. */
export async function wordClip({ g, n }: Spot): Promise<string> {
  await fromPhone();
  const version = get().index?.version ?? '0';
  const out = file(made(clipDir()), `${version}-${g}-${n}.m4a`);
  if (out.exists && out.size > 0) return out.uri;
  const p = pageOf(g);
  const pack = await packFile(p);
  const head = headOf(pack, `${get().index?.version}.${p}`);
  const c = head.w[`${g}:${n}`];
  if (!c) throw new Error('no such word');
  const h = pack.open();
  let part: Uint8Array;
  try {
    h.offset = head.at + c[0];
    part = h.readBytes(c[1]);
  } finally {
    h.close();
  }
  if (part.length !== c[1]) throw new Error('cut');
  drop(out);
  out.create();
  out.write(part);
  return out.uri;
}
/** Before a new listening, when nothing is being said. */
function tidyClips(): void {
  try {
    const L = list(clipDir());
    if (L.length > CLIPS_MAX) L.forEach(drop);
  } catch {
    /* Left for the next time. */
  }
}

// ── Downloads ──
let queue: number[] = [];
let total = 0;
let stopped = false;
let pumping = false;
let later: ReturnType<typeof setTimeout> | null = null;
/** How many times in a row the server was asked again by itself: it answers «busy» when many download at once. */
let again = 0;
const AGAIN_MS = [4_000, 15_000, 45_000];

async function readQueue(): Promise<void> {
  const q = (await readJson(file(root(), 'queue.json'))) as { L: number[]; total: number; stopped: boolean } | null;
  if (!q || queue.length || !Array.isArray(q.L)) return;
  queue = q.L.filter((p) => Number.isInteger(p) && p >= 0 && p < PAGES);
  total = Number(q.total) || queue.length;
  stopped = !!q.stopped;
  if (queue.length) tell(stopped ? 'stopped' : null);
}
function saveQueue(): void {
  try {
    if (queue.length) writeText(root(), 'queue.json', JSON.stringify({ L: queue, total, stopped }));
    else drop(file(root(), 'queue.json'));
  } catch {
    /* The download itself goes on; only its memory across a restart is lost. */
  }
}
const tell = (why: Why | null) => set({ job: queue.length ? { left: queue.length, total: Math.max(total, queue.length), why } : null });

/** `pages`: 0–603. Those already here are passed over. */
export function download(pages: readonly number[]): void {
  if (!canSay()) return;
  void fromPhone().then(() => {
    const kept = get().kept;
    const fresh = [...new Set(pages)].filter((p) => p >= 0 && p < PAGES && !kept.has(p) && !queue.includes(p));
    if (!queue.length) total = 0;
    queue.push(...fresh);
    total += fresh.length;
    stopped = false;
    again = 0;
    saveQueue();
    if (queue.length) tell(null);
    void openWords();
  });
}
/**
 * The words of a passage, kept for a tasmee' that is beginning: said with no wait, and with no
 * connection. Beside the student's own downloads, and whether or not he stopped those.
 */
export function keepPassage(a: number, b: number): void {
  if (!canSay()) return;
  tidyClips();
  void (async () => {
    for (let p = pageOf(a); p <= pageOf(b); p++) await packFile(p).catch(() => {});
  })();
}
export function stopDownload(): void {
  stopped = true;
  saveQueue();
  tell('stopped');
}
export function resumeDownload(): void {
  again = 0;
  stopped = false;
  saveQueue();
  void openWords();
}
/** What has come is kept; the rest is no longer wanted. */
export function forgetDownload(): void {
  queue = [];
  total = 0;
  saveQueue();
  tell(null);
}
/** Packs taken off the phone: these pages, or all. */
export function removeKept(pages?: readonly number[]): void {
  const x = get().index;
  const L = pages ?? [...get().kept];
  if (x) for (const p of L) drop(file(packDir(x.version), packName(p)));
  queue = queue.filter((p) => !L.includes(p));
  saveQueue();
  set({ kept: new Set([...get().kept].filter((p) => !L.includes(p))) });
  tell(get().job?.why ?? null);
}
/** About how many bytes: exact once the index is here. */
export function bytesOf(pages: readonly number[], x: WordsIndex | null = get().index): number {
  return pages.reduce((n, p) => n + (x ? x.pages[p][0] : 0), 0);
}

/** A lecture is being broadcast: the server's line is left to it. */
async function lectureNow(): Promise<boolean> {
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { getLiveNow } = require('@/api/live') as typeof import('@/api/live');
    const { queryKeys } = require('@/constants/queryKeys') as typeof import('@/constants/queryKeys');
    const { queryClient } = require('@/lib/queryClient') as typeof import('@/lib/queryClient');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const now = await queryClient.fetchQuery({ queryKey: queryKeys.liveNow, queryFn: getLiveNow, staleTime: LIVE_CHECK_MS });
    return !!now?.live;
  } catch {
    return false;
  }
}
onlineManager.subscribe((on) => void (on && get().job?.why === 'offline' && openWords()));

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  if (later) clearTimeout(later);
  later = null;
  let why: Why | null = null;
  try {
    while (queue.length && !stopped) {
      if (!onlineManager.isOnline()) { why = 'offline'; break; }
      if (await lectureNow()) { why = 'live'; break; }
      tell(null);
      const p = queue[0];
      try {
        await packFile(p);
      } catch (e) {
        why = e instanceof Refused ? 'nospace' : onlineManager.isOnline() ? 'error' : 'offline';
        break;
      }
      queue = queue.filter((o) => o !== p);
      again = 0;
      saveQueue();
    }
  } finally {
    pumping = false;
  }
  tell(stopped ? 'stopped' : why);
  if (stopped) return;
  if (why === 'live') later = setTimeout(() => void pump(), LIVE_CHECK_MS);
  // Spread, so that those turned away together do not come back together.
  else if (why === 'error' && again < AGAIN_MS.length) later = setTimeout(() => void pump(), AGAIN_MS[again++] * (0.5 + Math.random()));
}
