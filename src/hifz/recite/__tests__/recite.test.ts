/** The reciters' list, the order of listening, the files on the phone, and the player, over a phone and a server made here. */
import { createHash } from 'crypto';

import { G, pageOf, pageStart } from '../../engine/quran';
import { offered, readCatalog, readIndex, reciterOf } from '../catalog';
import { sounds, unitOf, type Order } from '../steps';

const mockDisk = new Map<string, Uint8Array>();
const mockNet = { free: 1e12, blobs: new Map<string, Uint8Array>(), down: new Set<string>(), spoil: 0, asked: [] as string[], live: false };
const mockEnv = { hifzAudioUrl: 'https://a.test' as string | null, hifzAudioAltUrl: 'https://b.test' as string | null };
jest.mock('@/lib/env', () => ({ env: new Proxy({}, { get: (_, k) => (mockEnv as Record<string | symbol, unknown>)[k] }) }));
jest.mock('@/quran/usage', () => ({ noteAudio: jest.fn(), markQuran: jest.fn(), QU: {} }));
jest.mock('@/api/live', () => ({ getLiveNow: async () => ({ live: mockNet.live ? { id: 'x' } : null, upcoming: [] }) }));
jest.mock('@/lib/queryClient', () => ({ queryClient: { fetchQuery: (o: { queryFn: () => unknown }) => o.queryFn() } }));
jest.mock('expo-file-system', () => {
  const join = (p: (string | { uri: string })[]) => p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/');
  class File {
    uri: string;
    constructor(...p: (string | { uri: string })[]) { this.uri = join(p); }
    get name() { return this.uri.split('/').pop()!; }
    get exists() { return mockDisk.has(this.uri); }
    get size() { return mockDisk.get(this.uri)?.length ?? 0; }
    create() { mockDisk.set(this.uri, new Uint8Array()); }
    write(x: string | Uint8Array) { mockDisk.set(this.uri, typeof x === 'string' ? new TextEncoder().encode(x) : x); }
    async text() { return new TextDecoder().decode(mockDisk.get(this.uri)!); }
    delete() { mockDisk.delete(this.uri); }
    rename(n: string) { const to = this.uri.replace(/[^/]*$/, n); mockDisk.set(to, mockDisk.get(this.uri)!); mockDisk.delete(this.uri); this.uri = to; }
    async move(to: File) { mockDisk.set(to.uri, mockDisk.get(this.uri)!); mockDisk.delete(this.uri); this.uri = to.uri; }
    info() { const b = mockDisk.get(this.uri); return { modificationTime: [...mockDisk.keys()].indexOf(this.uri), md5: b && jest.requireActual('crypto').createHash('md5').update(b).digest('hex') }; }
    open() { const b = mockDisk.get(this.uri)!; const h = { offset: 0, readBytes: (n: number) => b.slice(h.offset, h.offset + n), close: () => {} }; return h; }
    static async downloadFileAsync(url: string, to: File) {
      mockNet.asked.push(url);
      const { host, pathname } = new URL(url);
      if (mockNet.down.has(host)) throw new Error('down');
      const b = new Uint8Array(mockNet.blobs.get(pathname.slice(1))!);
      if (mockNet.spoil > 0) { mockNet.spoil--; b[0] ^= 255; }
      mockDisk.set(to.uri, b);
    }
  }
  class Directory {
    uri: string;
    constructor(...p: (string | { uri: string })[]) { this.uri = join(p); }
    get name() { return this.uri.split('/').pop()!; }
    get exists() { return true; }
    create() {}
    list() {
      const under = [...mockDisk.keys()].filter((k) => k.startsWith(`${this.uri}/`)).map((k) => k.slice(this.uri.length + 1));
      return [...new Set(under.map((k) => k.split('/')[0]))].map((n) => (under.includes(n) ? new File(this, n) : new Directory(this, n)));
    }
  }
  return { File, Directory, Paths: { document: 'file:///doc', cache: 'file:///cache', get availableDiskSpace() { return mockNet.free; } } };
});
type FakeList = { tracks: string[]; currentIndex: number; playing: boolean; playbackRate: number; fire: (e: string, x: unknown) => void; go: () => void };
const mockLists: FakeList[] = [];
const mockCalm: { fire: (e: string, x: unknown) => void; on: boolean; held: boolean }[] = [];
jest.mock('expo-audio', () => {
  const ears = () => { const L: [string, (x: unknown) => void][] = []; return { addListener: (e: string, f: (x: unknown) => void) => L.push([e, f]), fire: (e: string, x: unknown) => L.filter(([k]) => k === e).forEach(([, f]) => f(x)) }; };
  return {
    setAudioModeAsync: async () => {},
    createAudioPlaylist: ({ sources }: { sources: { uri: string }[] }) => {
      const l = {
        ...ears(), tracks: sources.map((s) => s.uri), currentIndex: 0, playing: false, playbackRate: 1,
        add: (s: { uri: string }) => l.tracks.push(s.uri), play: () => { l.playing = true; }, pause: () => { l.playing = false; }, destroy: () => {},
        skipTo: (i: number) => { l.currentIndex = i; }, go: () => { l.currentIndex++; l.fire('trackChanged', { currentIndex: l.currentIndex }); },
      };
      mockLists.push(l);
      return l;
    },
    createAudioPlayer: () => {
      const p = { ...ears(), on: false, held: false, play: () => { p.on = true; }, pause: () => { p.on = false; }, remove: () => {}, setActiveForLockScreen: (x: boolean) => { p.held = x; } };
      mockCalm.push(p);
      return p;
    },
  };
});

/* eslint-disable import/first */
import { clip, cutOf, current, download, forgetDownload, indexOf, openRecite, pagesOf, resumeDownload, stopDownload, useRecite } from '../files';
import { changeHow, listen, pause, resume, step, stopListening, useListening } from '../listen';
import { takeAudio } from '@/lib/audioOwner';

const md5 = (b: Uint8Array | string) => createHash('md5').update(b).digest('hex');
const flush = async (n = 60) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
/** A reciter whose ayah g is (g % 5) + 3 bytes of the value g % 251, and whose basmala is two bytes of 255. */
function serve(id: string, version = '1', change = -1) {
  const len: number[] = [], ms: number[] = [], bas: Record<string, [number, number]> = {}, pages: [number, string][] = [];
  for (let p = 0; p < 604; p++) {
    const bytes: number[] = [];
    for (let g = pageStart(p); g < pageStart(p + 1); g++) {
      const s = [...Array(114).keys()].find((i) => G(i + 1, 1) === g);
      if (s !== undefined && s !== 0 && s !== 8) { bas[s + 1] = [2, 500]; bytes.push(255, 255); }
      const n = (g % 5) + 3;
      len.push(n); ms.push(n * 1000);
      for (let i = 0; i < n; i++) bytes.push(p === change ? 7 : g % 251);
    }
    const b = new Uint8Array(bytes);
    mockNet.blobs.set(`${id}/${version}/p${String(p + 1).padStart(3, '0')}.mp3`, b);
    pages.push([b.length, md5(b)]);
  }
  const index = JSON.stringify({ v: 1, id, version, len, ms, bas, pages });
  mockNet.blobs.set(`${id}/${version}/index.json`, new TextEncoder().encode(index));
  return { id, name: `قارئ ${id}`, riwaya: 'حفص عن عاصم', source: 'س', version, enabled: true, bytes: pages.reduce((n, [x]) => n + x, 0), index: { bytes: index.length, md5: md5(index) } };
}
const publish = (c: object) => mockNet.blobs.set('catalog.json', new TextEncoder().encode(JSON.stringify(c)));
global.fetch = (async (url: string) => {
  const { host, pathname } = new URL(url);
  if (mockNet.down.has(host)) throw new Error('down');
  const b = mockNet.blobs.get(pathname.slice(1));
  return { ok: !!b, status: b ? 200 : 404, text: async () => new TextDecoder().decode(b) };
}) as unknown as typeof fetch;

const one = serve('one');
const order = (x: Partial<Order>) => [...sounds({ a: 0, b: 1, from: 0, loop: 'none', n: 1, gap: 0, ...x })].map((s) => `${s.k[0]}${s.g}`).join(' ');

beforeAll(async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  publish({ v: 1, default: 'one', reciters: [one] });
  await openRecite();
});

describe('القراء من الخادم وحده', () => {
  test('قارئ يضاف أو يوقف بتعديل القائمة، دون تحديث للتطبيق', () => {
    const c = readCatalog({ v: 1, default: 'one', reciters: [one, { ...one, id: 'ninth', name: 'قارئ تاسع', added: 'شيء لا يعرفه هذا الإصدار' }] });
    expect(offered(c).map((r) => r.name)).toEqual(['قارئ one', 'قارئ تاسع']);
    expect(reciterOf(c, 'ninth')!.id).toBe('ninth');
    const off = readCatalog({ v: 1, default: 'one', reciters: [one, { ...one, id: 'ninth', enabled: false }] });
    expect(reciterOf(off, 'ninth')!.id).toBe('one');
  });
  test('ما لا يُفهم يُترك وحده، ولا يُقبل اسم يخرج عن مجلده', () => {
    const c = readCatalog({ v: 1, default: 'x', reciters: [{ ...one, id: '../../etc' }, { ...one, version: '..' }, { id: 'half' }, null, one, one] });
    expect(c!.reciters.map((r) => r.id)).toEqual(['one']);
    expect(reciterOf(c, null)!.id).toBe('one');
    expect(readCatalog({ v: 2 })).toBeNull();
  });
});

describe('ترتيب التلاوة', () => {
  test('تكرار الآية والمقطع، والسكتة، والبسملة قبل أول السورة', () => {
    expect(order({})).toBe('a0 a1');
    expect(order({ loop: 'ayah', n: 2, gap: 1 })).toBe('a0 g0 a0 g0 a1 g1 a1 g1');
    expect(order({ loop: 'passage', n: 2, from: 1 })).toBe('a1 a0 a1');
    const s = G(2, 1);
    expect(order({ a: s - 1, b: s, from: s - 1, loop: 'ayah', n: 2 })).toBe(`a${s - 1} a${s - 1} b${s} a${s} a${s}`);
    expect(order({ a: G(9, 1), b: G(9, 1), from: G(9, 1) })).toBe(`a${G(9, 1)}`);
  });
  test('الآيات الموصولة بلا سكتة تُسمع معًا: لا يبدأ الاستماع ولا ينتهي ولا يتكرر بينها (المالك، 2026-12-20)', () => {
    const join = new Set([1, 2]);
    // The press on the third of a joined three begins at the first; the passage ends where the reciter stopped.
    expect(order({ a: 0, b: 1, from: 2, join })).toBe('a1 a2 a3');
    expect(order({ a: 0, b: 1, join })).toBe('a0 a1 a2 a3');
    expect(order({ a: 0, b: 3, loop: 'ayah', n: 2, gap: 1, join })).toBe('a0 g0 a0 g0 a1 a2 a3 g1 a1 a2 a3 g1');
    const gaps = [...sounds({ a: 1, b: 1, from: 1, loop: 'none', n: 1, gap: 1, join })].filter((s) => s.k === 'gap');
    expect(gaps).toEqual([{ k: 'gap', g: 1, at: 1, to: 3 }]);
    expect(unitOf(2, join)).toEqual([1, 3]);
    expect(unitOf(0, join)).toEqual([0, 0]);
  });
  test('فهرس قديم بلا وصل يُقرأ كما كان، وما لا يُفهم من الوصل يُترك', () => {
    const r = { ...one, id: 'one' };
    const base = { v: 1, id: 'one', version: one.version, len: Array(6236).fill(1), ms: Array(6236).fill(1), bas: {}, pages: Array(604).fill([1, 'a'.repeat(32)]) };
    expect(readIndex(base, r)!.join).toBeUndefined();
    expect(readIndex({ ...base, join: [3, -1, 1.5, 'x', 6235, 9] }, r)!.join).toEqual([3, 9]);
  });
  test('بلا حد لا ينتهي', () => {
    const L = sounds({ a: 3, b: 3, from: 3, loop: 'ayah', n: 0, gap: 0 });
    for (let i = 0; i < 1000; i++) expect(L.next().value).toMatchObject({ g: 3 });
  });
});

describe('الملفات', () => {
  test('تُقص الآية وحدها، ولا يدخل فيها شيء مما بعدها ولا من البسملة', async () => {
    const r = current(null)!;
    const x = await indexOf(r);
    for (const g of [0, 6, G(2, 1), G(114, 1), G(114, 6)]) {
      const c = (await clip(r, x, g))!;
      expect([...mockDisk.get(c.uri)!]).toEqual(Array((g % 5) + 3).fill(g % 251));
    }
    expect([...mockDisk.get((await clip(r, x, G(114, 1), true))!.uri)!]).toEqual([255, 255]);
    expect(cutOf(x, G(9, 1), true).bytes).toBe(0);
  });
  test('ملف تالف يُطلب مرة أخرى، ولا يُعتمد', async () => {
    const r = current(null)!;
    mockNet.spoil = 1;
    const c = (await clip(r, await indexOf(r), pageStart(50)))!;
    expect(mockDisk.get(c.uri)![0]).toBe(pageStart(50) % 251);
  }, 15_000);
  test('شبكة تحجب الطريق الأول: يعمل الثاني', async () => {
    mockNet.down.add('a.test');
    const r = current(null)!;
    await clip(r, await indexOf(r), pageStart(60));
    expect(mockNet.asked.at(-1)).toContain('https://b.test');
    mockNet.down.clear();
  }, 15_000);
  test('يُنزّل ما طُلب، ويعمل والخادم متوقف، ولا يُنزّل مرتين', async () => {
    download('one', pagesOf(pageStart(100), pageStart(102)));
    await flush(300);
    expect([...useRecite.getState().kept.one]).toEqual([100, 101, 102]);
    expect(useRecite.getState().job).toBeNull();
    const n = mockNet.asked.length;
    download('one', [100, 101]);
    mockNet.down.add('a.test').add('b.test');
    const r = current(null)!;
    await clip(r, await indexOf(r), pageStart(101));
    expect(mockNet.asked).toHaveLength(n);
    mockNet.down.clear();
  });
  test('إيقاف ثم إكمال، والمحاضرة المباشرة توقفه، وامتلاء الهاتف', async () => {
    download('one', [200, 201, 202, 203]);
    stopDownload();
    await flush(300);
    expect(useRecite.getState().job).toMatchObject({ why: 'stopped' });
    const left = useRecite.getState().job!.left;
    mockNet.live = true;
    resumeDownload();
    await flush(300);
    expect(useRecite.getState().job).toMatchObject({ why: 'live', left });
    mockNet.live = false;
    mockNet.free = 10;
    resumeDownload();
    await flush(300);
    expect(useRecite.getState().job).toMatchObject({ why: 'nospace' });
    mockNet.free = 1e12;
    resumeDownload();
    await flush(500);
    expect(useRecite.getState().job).toBeNull();
    expect(useRecite.getState().kept.one.has(203)).toBe(true);
    forgetDownload();
  }, 15_000);
  test('نسخة مصححة لا تُعيد إلا الصفحة التي تغيّرت', async () => {
    const fixed = serve('one', '2', 101);
    await indexOf(fixed);
    expect([...useRecite.getState().kept.one]).toEqual(expect.arrayContaining([100, 102]));
    expect(useRecite.getState().kept.one.has(101)).toBe(false);
  });
});

describe('الاستماع', () => {
  const how = { loop: 'none' as const, n: 0, gap: 0, speed: 1 };
  const start = async (a: number, b: number, x: Partial<{ loop: 'none' | 'ayah' | 'passage'; n: number; gap: number; speed: number }> = {}) => {
    await listen(current(null)!, a, b, a, { ...how, ...x });
    await flush(200);
    return mockLists.at(-1)!;
  };
  afterEach(() => stopListening());
  test('يُجهَّز القليل مقدمًا، وينتهي عند آخر المقطع', async () => {
    const l = await start(0, 2);
    expect(l.tracks).toHaveLength(4); // three ayat and the end
    expect(useListening.getState()).toMatchObject({ state: 'on', g: 0 });
    l.go();
    expect(useListening.getState().g).toBe(1);
    l.go();
    l.go();
    expect(useListening.getState().state).toBe('off');
    expect(mockCalm.at(-1)!.held).toBe(false);
    const long = await start(0, 200);
    expect(long.tracks.length).toBeLessThan(10);
  });
  test('السكتة بقدر الآية، والسرعة تتغير في مكانها', async () => {
    const l = await start(0, 0, { gap: 2, speed: 1.25 });
    expect(l.tracks[1]).toContain('silence-60.wav'); // 3 s, twice
    expect(l.playbackRate).toBe(1.25);
    changeHow(current(null)!, { ...how, gap: 2, speed: 0.75 });
    expect(mockLists.at(-1)).toBe(l);
    expect(l.playbackRate).toBe(0.75);
  });
  test('قارئ آخر: يكمل من الآية نفسها، ولا يتكلم إن كان متوقفًا', async () => {
    const l = await start(0, 3);
    l.go();
    const other = { ...current(null)!, name: 'آخر' };
    changeHow({ ...other, id: `${other.id}x` }, how);
    await flush();
    expect(useListening.getState().g).toBe(1);
    stopListening();
    const m = await start(0, 3);
    m.go();
    pause();
    const made = mockLists.length;
    changeHow(current(null)!, { ...how, loop: 'ayah' });
    await flush();
    expect(mockLists).toHaveLength(made);
    expect(useListening.getState()).toMatchObject({ state: 'paused', g: 1 });
    await resume();
    await flush(200);
    expect(mockLists).toHaveLength(made + 1);
    expect(useListening.getState()).toMatchObject({ state: 'on', g: 1 });
  });
  test('ما يبدأ بعده يوقفه، ولا يعود وحده', async () => {
    const l = await start(0, 3);
    await takeAudio('recording');
    expect(l.playing).toBe(false);
    expect(useListening.getState().state).toBe('paused');
    await resume();
    expect(l.playing).toBe(true);
  });
  test('زر الإيقاف من الشاشة المقفلة، والآية التالية', async () => {
    const l = await start(0, 3);
    const c = mockCalm.at(-1)!;
    c.fire('playbackStatusUpdate', { playing: true });
    c.fire('playbackStatusUpdate', { playing: false, isBuffering: false });
    expect(l.playing).toBe(false);
    c.fire('playbackStatusUpdate', { playing: true });
    await flush();
    expect(l.playing).toBe(true);
    step(1);
    await flush(200);
    expect(useListening.getState().g).toBe(1);
  });
  test('انقطاع الشبكة يُقال، ولا يبقى معلقًا', async () => {
    jest.useFakeTimers();
    mockNet.down.add('a.test').add('b.test');
    void listen(current(null)!, pageStart(400), pageStart(400) + 1, pageStart(400), how);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(useListening.getState()).toMatchObject({ state: 'failed', g: pageStart(400) });
    mockNet.down.clear();
    jest.useRealTimers();
  });
  test('pause لا يعود إلى التشغيل إن وصل الملف بعده', async () => {
    void listen(current(null)!, pageStart(300), pageStart(300) + 2, pageStart(300), how);
    await flush(3);
    pause();
    await flush(300);
    expect(useListening.getState().state).toBe('paused');
  });
});
