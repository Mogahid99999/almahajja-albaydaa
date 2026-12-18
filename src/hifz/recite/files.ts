/**
 * The recitations on the phone. One file per page of the mushaf:
 *   document/recitations/catalog.json          the last list of reciters
 *   document/recitations/<id>/index.json       cut points and checksums
 *   document/recitations/<id>/p001.mp3 …       what the student downloaded
 *   document/recitations/queue.json            what is still wanted
 *   cache/recitations/<id>/p001.mp3 …          what was only listened to, up to CACHE_MAX
 *   cache/recitation-clips/                    single ayat cut for the player
 * A page counts only once its checksum is the index's. What is downloaded works
 * with the server down.
 */
import { noteAudio } from '@/quran/usage';
import { onlineManager } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';
import { create } from 'zustand';

import { getLiveNow } from '@/api/live';
import { queryKeys } from '@/constants/queryKeys';
import { env } from '@/lib/env';
import { queryClient } from '@/lib/queryClient';

import { pageOf, pageStart, suraOf } from '../engine/quran';
import { readCatalog, readIndex, reciterOf, type Catalog, type Index, type Reciter } from './catalog';
import { opens } from './steps';

export const CACHE_MAX = 200 * 1048576;
const ROOM = 50 * 1048576;
const LIVE_CHECK_MS = 2 * 60_000;
const CATALOG_MS = 10 * 60_000;
const PAGES = 604;

/** Why a download is not moving: the student stopped it, a lecture is live, or what is missing. */
export type Why = 'stopped' | 'live' | 'offline' | 'nospace' | 'error';
export type Job = { id: string; page: number; left: number; total: number; why: Why | null };
type Recite = {
  catalog: Catalog | null;
  /** The list could not be had, and there is none from before. */
  noList: boolean;
  /** Pages kept on the phone (0–603), by reciter. */
  kept: Record<string, ReadonlySet<number>>;
  job: Job | null;
};
export const useRecite = create<Recite>(() => ({ catalog: null, noList: false, kept: {}, job: null }));
const { getState: get, setState: set } = useRecite;

export const canListen = (): boolean => !!env.hifzAudioUrl;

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
        const x = await get1(`${ways[k]}/${path}`);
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
const json = (url: string) => {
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
const keepDir = (id?: string) => new Directory(Paths.document, 'recitations', ...(id ? [id] : []));
const cacheDir = (id?: string) => new Directory(Paths.cache, 'recitations', ...(id ? [id] : []));
const clipDir = () => new Directory(Paths.cache, 'recitation-clips');
const made = (d: Directory): Directory => {
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};
const pageName = (p: number) => `p${String(p + 1).padStart(3, '0')}.mp3`;
const pageAt = (name: string) => (/^p\d{3}\.mp3$/.test(name) ? Number(name.slice(1, 4)) - 1 : -1);
const list = (d: Directory): File[] => (d.exists ? d.list().filter((x): x is File => x instanceof File) : []);
const drop = (f: File) => {
  try {
    if (f.exists) f.delete();
  } catch {
    /* Tried again the next time. */
  }
};
async function readJson(f: File): Promise<unknown> {
  try {
    return f.exists ? JSON.parse(await f.text()) : null;
  } catch {
    return null;
  }
}
function writeText(dir: Directory, name: string, text: string): void {
  const tmp = new File(made(dir), `${name}.tmp`);
  drop(tmp);
  tmp.create();
  tmp.write(text);
  drop(new File(dir, name));
  tmp.rename(name);
}

// ── The list of reciters ──
let asked = 0;
let opening: Promise<void> | null = null;
/** The list kept from before at once, then the server's, at most once in ten minutes. */
export function openRecite(): Promise<void> {
  if (!canListen()) return Promise.resolve();
  return (opening ??= (async () => {
    if (!get().catalog) {
      const old = readCatalog(await readJson(new File(keepDir(), 'catalog.json')));
      if (old) set({ catalog: old });
      await readQueue();
    }
    if (Date.now() - asked > CATALOG_MS) {
      try {
        const text = await fromServer('catalog.json', json);
        const fresh = readCatalog(JSON.parse(text));
        if (fresh) {
          asked = Date.now();
          writeText(keepDir(), 'catalog.json', text);
          set({ catalog: fresh, noList: false });
        }
      } catch {
        /* The old list stays. */
      }
      if (!get().catalog) set({ noList: true });
    }
    for (const d of keepDir().exists ? keepDir().list() : []) if (d instanceof Directory && !get().kept[d.name]) await countKept(d.name);
    void pump();
  })().catch((e) => console.warn('recite: open', e instanceof Error ? e.message : '')).finally(() => { opening = null; }));
}

// ── Indexes ──
const indexes = new Map<string, { md5: string; x: Promise<Index> }>();
export function indexOf(r: Reciter): Promise<Index> {
  const had = indexes.get(r.id);
  if (had?.md5 === r.index.md5) return had.x;
  const x = loadIndex(r);
  indexes.set(r.id, { md5: r.index.md5, x });
  x.catch(() => indexes.delete(r.id));
  return x;
}
async function loadIndex(r: Reciter): Promise<Index> {
  const dir = made(keepDir(r.id));
  const file = new File(dir, 'index.json');
  const old = readIndex(await readJson(file), r);
  if (old && file.info({ md5: true }).md5 === r.index.md5) return old;
  try {
    const text = await fromServer(`${r.id}/${r.version}/index.json`, json);
    const fresh = readIndex(JSON.parse(text), r);
    if (!fresh) throw new Error('index');
    // A corrected version: only the pages that changed are let go.
    for (const d of [dir, cacheDir(r.id)])
      for (const f of list(d)) {
        const p = pageAt(f.name);
        if (p >= 0 && (!old || old.pages[p][1] !== fresh.pages[p][1])) drop(f);
      }
    writeText(dir, 'index.json', text);
    await countKept(r.id);
    return fresh;
  } catch (e) {
    if (old) return old;
    throw e;
  }
}
async function countKept(id: string): Promise<void> {
  const x = (await readJson(new File(keepDir(id), 'index.json'))) as Index | null;
  const L = x ? list(keepDir(id)).filter((f) => pageAt(f.name) >= 0 && f.size === x.pages?.[pageAt(f.name)]?.[0]).map((f) => pageAt(f.name)) : [];
  set((s) => ({ kept: { ...s.kept, [id]: new Set(L) } }));
}

// ── Pages ──
const busy = new Map<string, Promise<File>>();
/** The page's file, from the phone or the server. `keep`: for good, and not only until the space is needed. */
export function pageFile(r: Reciter, x: Index, p: number, keep = false): Promise<File> {
  const kept = new File(keepDir(r.id), pageName(p));
  if (kept.exists && kept.size === x.pages[p][0]) return Promise.resolve(kept);
  const key = `${r.id}.${p}`;
  const running = busy.get(key);
  if (running) return running.then(() => pageFile(r, x, p, keep));
  const work = bring(r, x, p, keep).finally(() => busy.delete(key));
  busy.set(key, work);
  return work;
}
async function bring(r: Reciter, x: Index, p: number, keep: boolean): Promise<File> {
  const [bytes, md5] = x.pages[p];
  const name = pageName(p);
  const heard = new File(cacheDir(r.id), name);
  const dest = new File(made(keep ? keepDir(r.id) : cacheDir(r.id)), name);
  if (heard.exists && heard.size === bytes) {
    if (!keep) return heard;
    await heard.move(dest);
    return dest;
  }
  if (Paths.availableDiskSpace < bytes + ROOM) throw new Refused('nospace');
  const tmp = new File(made(cacheDir()), `${r.id}-${name}.part`);
  try {
    await fromServer(`${r.id}/${x.version}/${name}`, async (url) => {
      drop(tmp);
      await File.downloadFileAsync(url, tmp, { idempotent: true });
      if (tmp.size !== bytes || tmp.info({ md5: true }).md5 !== md5) {
        drop(tmp);
        throw new Error('damaged');
      }
    });
  } catch (e) {
    noteAudio(r.id, { err: 1 });
    throw e;
  }
  noteAudio(r.id, { dl: 1, kb: bytes / 1024 });
  drop(dest);
  await tmp.move(dest);
  if (!keep) shrink(dest.uri);
  return dest;
}
/** The oldest of what was only listened to goes first. */
function shrink(except: string): void {
  const all = (cacheDir().exists ? cacheDir().list() : []).flatMap((d) => (d instanceof Directory ? list(d) : [])).map((f) => ({ f, size: f.size, at: f.info().modificationTime ?? 0 }));
  let total = all.reduce((n, o) => n + o.size, 0);
  for (const o of all.sort((m, n) => m.at - n.at)) {
    if (total <= CACHE_MAX) return;
    if (o.f.uri === except) continue;
    drop(o.f);
    total -= o.size;
  }
}

// ── One ayah ──
/** Where it lies in its page's file. The basmala stands just before the first ayah of its sura. */
export function cutOf(x: Index, g: number, basmala = false): { p: number; at: number; bytes: number; ms: number } {
  const p = pageOf(g);
  let at = 0;
  const bas = (i: number) => (opens(i) ? x.bas[suraOf(i) + 1] : undefined);
  for (let i = pageStart(p); i < g; i++) at += (bas(i)?.[0] ?? 0) + x.len[i];
  const b = bas(g);
  if (basmala) return { p, at, bytes: b?.[0] ?? 0, ms: b?.[1] ?? 0 };
  return { p, at: at + (b?.[0] ?? 0), bytes: x.len[g], ms: x.ms[g] };
}
/** The ayah alone, as a file for the player: nothing of the ayah after it can be heard. */
export async function clip(r: Reciter, x: Index, g: number, basmala = false): Promise<{ uri: string; ms: number } | null> {
  const c = cutOf(x, g, basmala);
  if (!c.bytes) return null;
  const out = new File(made(clipDir()), `${r.id}-${x.pages[c.p][1].slice(0, 8)}-${g}${basmala ? 'b' : ''}.mp3`);
  if (out.exists && out.size === c.bytes) return { uri: out.uri, ms: c.ms };
  const page = await pageFile(r, x, c.p);
  const h = page.open();
  let part: Uint8Array;
  try {
    h.offset = c.at;
    part = h.readBytes(c.bytes);
  } finally {
    h.close();
  }
  if (part.length !== c.bytes) throw new Error('cut');
  drop(out);
  out.create();
  out.write(part);
  return { uri: out.uri, ms: c.ms };
}
/** Silence for the student's own turn: a plain WAV, 8 kHz, one byte a sample. */
export function silence(ms: number): string {
  const tenths = Math.min(600, Math.max(1, Math.round(ms / 100)));
  const out = new File(made(clipDir()), `silence-${tenths}.wav`);
  const n = tenths * 800;
  if (out.exists && out.size === n + 44) return out.uri;
  const b = new Uint8Array(n + 44).fill(128);
  const v = new DataView(b.buffer);
  const tag = (at: number, t: string) => [...t].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, n + 36, true); tag(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); tag(36, 'data'); v.setUint32(40, n, true);
  drop(out);
  out.create();
  out.write(b);
  return out.uri;
}
/** Before a new listening, when nothing plays. */
export function tidyClips(): void {
  const L = list(clipDir());
  if (L.length > 300) L.forEach(drop);
}

// ── Downloads ──
type Want = { id: string; pages: number[] };
let queue: Want[] = [];
let total = 0;
let stopped = false;
let pumping = false;
let later: ReturnType<typeof setTimeout> | null = null;
/** How many times in a row the server was asked again by itself: it answers «busy» when many download at once. */
let again = 0;
const AGAIN_MS = [4_000, 15_000, 45_000];

async function readQueue(): Promise<void> {
  const q = (await readJson(new File(keepDir(), 'queue.json'))) as { L: Want[]; total: number; stopped: boolean } | null;
  if (!q || queue.length || !Array.isArray(q.L)) return;
  queue = q.L.filter((w) => typeof w?.id === 'string' && Array.isArray(w.pages));
  ({ total, stopped } = q);
  if (queue.length) tell(stopped ? 'stopped' : null);
}
/** A download left by the app closing goes on when the module is next opened. Nothing is asked of the server when there is none. */
export function goOnDownloading(): void {
  if (canListen() && new File(keepDir(), 'queue.json').exists) void openRecite();
}
const left = () => queue.reduce((n, w) => n + w.pages.length, 0);
function saveQueue(): void {
  if (queue.length) writeText(keepDir(), 'queue.json', JSON.stringify({ L: queue, total, stopped }));
  else drop(new File(keepDir(), 'queue.json'));
}
const tell = (why: Why | null) => set({ job: queue.length ? { id: queue[0].id, page: queue[0].pages[0], left: left(), total: Math.max(total, left()), why } : null });

/** `pages`: 0–603. Those already here are passed over. */
export function download(id: string, pages: readonly number[]): void {
  const kept = get().kept[id];
  const was = queue.find((w) => w.id === id);
  const fresh = pages.filter((p) => p >= 0 && p < PAGES && !kept?.has(p) && !was?.pages.includes(p));
  if (!queue.length) total = 0;
  if (was) was.pages.push(...fresh);
  else if (fresh.length) queue.push({ id, pages: fresh });
  total += fresh.length;
  stopped = false;
  saveQueue();
  void pump();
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
  void pump();
}
/** What has come is kept; the rest is no longer wanted. */
export function forgetDownload(): void {
  queue = [];
  total = 0;
  saveQueue();
  tell(null);
}

/** A lecture is being broadcast: the server's line is left to it. */
async function lectureNow(): Promise<boolean> {
  try {
    const now = await queryClient.fetchQuery({ queryKey: queryKeys.liveNow, queryFn: getLiveNow, staleTime: LIVE_CHECK_MS });
    return !!now?.live;
  } catch {
    return false;
  }
}
onlineManager.subscribe((on) => void (on && get().job?.why === 'offline' && pump()));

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
      const w = queue[0];
      const r = get().catalog?.reciters.find((o) => o.id === w.id && o.enabled);
      // Withdrawn since, or done.
      if (!w.pages.length || (get().catalog && !r)) { queue = queue.filter((o) => o !== w); saveQueue(); continue; }
      if (!r) { why = 'error'; break; }
      tell(null);
      const p = w.pages[0];
      try {
        await pageFile(r, await indexOf(r), p, true);
      } catch (e) {
        why = e instanceof Refused ? 'nospace' : onlineManager.isOnline() ? 'error' : 'offline';
        break;
      }
      w.pages = w.pages.filter((o) => o !== p);
      again = 0;
      if (!w.pages.length) queue = queue.filter((o) => o !== w);
      set((s) => ({ kept: { ...s.kept, [w.id]: new Set(s.kept[w.id]).add(p) } }));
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

/** Pages taken off the phone. */
export function removeKept(id: string, pages?: readonly number[]): void {
  const kept = get().kept[id] ?? new Set<number>();
  const L = pages ?? [...kept];
  for (const p of L) drop(new File(keepDir(id), pageName(p)));
  queue = queue.map((w) => (w.id === id ? { id, pages: w.pages.filter((p) => !L.includes(p)) } : w)).filter((w) => w.pages.length);
  saveQueue();
  set({ kept: { ...get().kept, [id]: new Set([...kept].filter((p) => !L.includes(p))) } });
  tell(get().job?.why ?? null);
}
/** About how many bytes: exact once the reciter's index is here. */
export function bytesOf(r: Reciter, pages: readonly number[], x?: Index | null): number {
  return pages.reduce((n, p) => n + (x ? x.pages[p][0] : r.bytes / PAGES), 0);
}
export const current = (want: string | null): Reciter | null => reciterOf(get().catalog, want);
export const pagesOf = (a: number, b: number): number[] => Array.from({ length: pageOf(b) - pageOf(a) + 1 }, (_, i) => pageOf(a) + i);
