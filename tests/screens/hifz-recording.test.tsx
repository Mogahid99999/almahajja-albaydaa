/** Recording one's own recitation: the real screens and database, with a phone's recorder and files in their place. */
import { cleanup, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { files, labels, open, path, settle, tap } from './hifz/app';

/** The files of the phone, by address. */
const mockDisk = new Map<string, number>();
const mockMic = { granted: true, uri: null as string | null, on: false, n: 0, silenced: null as null | ((e: { silenced: boolean }) => void) };
const mockFolder = { root: null as string | null, reachable: true };
jest.mock('expo-router', () => new Proxy({}, { get: (_, k) => (jest.requireActual('./hifz/app') as { expoRouter: Record<string | symbol, unknown> }).expoRouter[k] }));
jest.mock('@/hifz/db/open', () => ({
  openHifzDb: (uid: string) => {
    const { files: f } = jest.requireActual('./hifz/app');
    return jest.requireActual('@/hifz/testing/nodeDb').nodeDb((f[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:')));
  },
}));
jest.mock('@/mushaf/text', () => {
  const text = jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
  return { useQuranText: () => ({ text, error: false }), loadQuranText: async () => text };
});
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), useFonts: () => [true, null] }));
jest.mock('@/mushaf/pack', () => {
  const pack = () => ({ initPack: async () => {}, activePackUri: () => null, cachedGlyphIndex: () => null, loadGlyphIndex: async () => null, fetchDownloadSize: async () => null, usePackStore: (f: (s: unknown) => unknown) => f({ status: { state: 'none' } }) });
  return { madinahPack: pack(), tajweedPack: pack(), toMB: (b: number) => b };
});
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
jest.mock('@/lib/notifications', () => ({ ensurePermission: async () => 'granted' }));
jest.mock('expo-keep-awake', () => ({ activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => {}) }));
jest.mock('../../modules/live-audio', () => ({ liveAudio: { startMicWatch: () => true, stopMicWatch: () => {}, addListener: (_: string, f: () => void) => { mockMic.silenced = f; return { remove: () => (mockMic.silenced = null) }; } } }));
jest.mock('expo-audio', () => ({
  AudioQuality: {}, IOSOutputFormat: {},
  requestRecordingPermissionsAsync: async () => ({ granted: mockMic.granted, canAskAgain: false }),
  setAudioModeAsync: async () => {},
  useAudioRecorder: () => ({
    get uri() { return mockMic.uri; },
    prepareToRecordAsync: async () => { mockMic.uri = `file:///take-${++mockMic.n}.aac`; mockDisk.set(mockMic.uri, 0); },
    record: () => { mockMic.on = true; },
    stop: async () => { if (mockMic.on) mockDisk.set(mockMic.uri!, 60_000); mockMic.on = false; },
  }),
  useAudioPlayer: () => ({ play: () => {}, pause: () => {}, seekTo: async () => {} }),
  useAudioPlayerStatus: () => ({ playing: false, currentTime: 0, duration: 0, didJustFinish: false }),
}));
jest.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    exists = true;
    constructor(...p: (string | Directory)[]) { this.uri = p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/'); }
    create() {}
  }
  class File {
    uri: string;
    constructor(...p: (string | Directory)[]) { this.uri = p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/'); }
    get exists() { return mockDisk.has(this.uri); }
    get size() { return mockDisk.get(this.uri) ?? 0; }
    delete() { mockDisk.delete(this.uri); }
    async move(to: File) { mockDisk.set(to.uri, this.size); mockDisk.delete(this.uri); this.uri = to.uri; }
    async copy(to: File) { mockDisk.set(to.uri, this.size); }
  }
  return { File, Directory, Paths: { document: 'file:///app', availableDiskSpace: 1e10 } };
});
jest.mock('expo-file-system/legacy', () => ({ StorageAccessFramework: { readDirectoryAsync: async (uri: string) => { if (!mockFolder.reachable) throw new Error('revoked'); return [...mockDisk.keys()].filter((k) => k.startsWith(`${uri}/`)); } } }));
jest.mock('@/stores/publicStorageStore', () => ({ usePublicStorageStore: { getState: () => ({ rootUri: mockFolder.root }) } }));
jest.mock('@/lib/publicFolder', () => {
  const { File } = jest.requireMock('expo-file-system');
  return {
    APP_FOLDER: 'المحجة البيضاء', RECORDINGS_FOLDER: 'تسجيلات التسميع',
    ensurePublicRoot: async () => (mockFolder.root = 'content://root'), ensurePublicAppFolder: async (r: string) => r, ensurePublicSectionDir: async (a: string, s: string) => `${a}/${s}`,
    safDisplayName: (u: string) => u.slice(u.lastIndexOf('/') + 1),
    writePublicFile: async (path: string, _: string, produce: (f: unknown) => Promise<void>) => { const f = new File(`content://root/${path}`); await produce(f); return f.uri; },
  };
});

/* eslint-disable import/first */
import Home from '@/hifz/ui/screens/Home';
import Pick from '@/hifz/ui/screens/Pick';
import Session from '@/hifz/ui/screens/Session';
import { Log } from '@/hifz/ui/screens/Records';
import { findInFolder, savedOf, tidyRecordings } from '@/hifz/recording';
import { closeHifz, openHifz, useHifz } from '@/hifz/store';
/* eslint-enable import/first */

jest.setTimeout(30_000);
const ROUTES = { '': Home, pick: Pick, session: Session, log: Log };
const h = () => useHifz.getState();
const saved = () => savedOf(h().recs);
const seen = () => screen.getAllByText(/./).map((n) => String(n.props.children)).join(' | ');
let leaveApp: ((s: string) => void)[] = [];

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 17, 9) });
  leaveApp = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, f) => {
    leaveApp.push(f as (s: string) => void);
    return { remove: () => void (leaveApp = leaveApp.filter((x) => x !== f)) } as never;
  });
  for (const k of Object.keys(files)) delete files[k];
  mockDisk.clear();
  Object.assign(mockMic, { granted: true, uri: null, on: false, silenced: null });
  Object.assign(mockFolder, { root: null, reachable: true });
  closeHifz();
  useHifz.setState({ toast: null });
  await openHifz('u1');
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});
async function recite() {
  await open(ROUTES);
  await tap('تسميع');
  await tap(/^سورة الناس/);
  await tap('ابدأ التسميع');
  expect(path()).toBe('session');
}
async function reopen() {
  await cleanup();
  closeHifz();
  await openHifz('u1');
  await tidyRecordings();
}

test('recorded, heard with the text, saved: kept with the session, on this phone alone', async () => {
  await recite();
  expect(labels()).toContain('سجّل صوتي');
  await tap('سجّل صوتي');
  expect(mockMic.on).toBe(true);
  jest.setSystemTime(Date.now() + 75_000);
  await tap('إيقاف التسجيل');
  expect(seen()).toContain('توقف التسجيل، ولم يُحفظ بعد.');
  expect(labels()).toContain('الاستماع إلى التسجيل');
  expect(h().events).toHaveLength(0);
  await tap('احفظه');
  const [e] = h().events;
  expect(saved()).toMatchObject([{ event_id: e.id, seconds: 75, bytes: 60_000, state: 'app' }]);
  // Nothing about it in what is sent to the account.
  expect(JSON.stringify(h().events)).not.toMatch(/aac|record/);
  await open(ROUTES, 'log');
  expect(seen()).toContain('فيها تسجيل');
  await tap('تسجيلاتي (١)');
  expect(seen()).toContain('لا تُرفع إلى أي مكان');
  await tap(/^سورة الناس/);
  await tap('احذف التسجيل');
  expect(saved()).toHaveLength(0);
  await tap('تراجع');
  expect(saved()).toHaveLength(1);
});
test('cancelled, or done again: one take at the end, and the rest is cleaned away', async () => {
  await recite();
  await tap('سجّل صوتي');
  await tap('إلغاء');
  await tap('سجّل صوتي');
  await tap('إيقاف التسجيل');
  await tap('أعده');
  await tap('إيقاف التسجيل');
  await tap('احفظه');
  expect(saved()).toHaveLength(1);
  await reopen();
  expect([h().recs.length, mockDisk.size]).toEqual([1, 1]);
});
test('a call, and leaving the app: it stops and what was recorded stays', async () => {
  await recite();
  await tap('سجّل صوتي');
  mockMic.silenced!({ silenced: true });
  await settle();
  expect(mockMic.on).toBe(false);
  expect(seen()).toContain('أخذ الميكروفونَ اتصالٌ أو تطبيق آخر');
  await tap('أعده');
  for (const f of leaveApp) f('background');
  await settle();
  expect(mockMic.on).toBe(false);
  expect(seen()).toContain('توقف التسجيل عند خروجك من التطبيق');
  expect(labels()).toContain('احفظه');
});
test('leaving the session in the middle: the recording is saved with it, and joins the session when it is finished', async () => {
  await recite();
  await tap('سجّل صوتي');
  await tap('الخروج من الجلسة');
  expect([path(), mockMic.on, saved().length]).toEqual(['', false, 1]);
  await tap(/^أكمل/);
  expect(seen()).toContain('معك تسجيل محفوظ');
  await tap('انتهيت');
  expect(saved()[0].event_id).toBe(h().events[0].id);
});
test('the app closed while recording: found at the next opening', async () => {
  await recite();
  await tap('سجّل صوتي');
  const uri = mockMic.uri!;
  // Killed: nothing was stopped, the file has what was written.
  files.u2 = files.u1;
  await cleanup();
  await settle();
  mockDisk.set(uri, 120_000);
  useHifz.setState({ recs: h().recs.map((r) => ({ ...r, seconds: 0 })) });
  await tidyRecordings();
  await open(ROUTES);
  expect(seen()).toContain('وُجد تسجيل لم يُحفظ');
  await tap('احفظه');
  expect(saved()).toMatchObject([{ seconds: 20, state: 'app' }]);
});
test('with a folder chosen it goes there; without one it waits inside the app', async () => {
  await recite();
  await tap('سجّل صوتي');
  await tap('إيقاف التسجيل');
  await tap('احفظه');
  expect(saved()[0].uri).toMatch(/^file:/);
  if (jest.requireActual('react-native').Platform.OS !== 'android') jest.replaceProperty(jest.requireActual('react-native').Platform, 'OS', 'android');
  await open(ROUTES, 'log', { f: 'rec' });
  await tap('اختر المجلد');
  expect(saved()).toMatchObject([{ state: 'folder', uri: expect.stringMatching(/^content:.*تسجيلات التسميع\/2026-12-17_0900_114-الناس-001_114-الناس-006_\w{5}\.aac$/) }]);
  expect(mockDisk.size).toBe(1);
  // Installed again: the phone knows nothing, the folder still has it.
  await cleanup();
  closeHifz();
  delete files.u1;
  await openHifz('u1');
  expect(saved()).toHaveLength(0);
  expect(await findInFolder()).toBe(1);
  expect(await findInFolder()).toBe(0);
  expect(saved()).toMatchObject([{ a: 6230, b: 6235, state: 'folder' }]);
});
test('no permission: said, and nothing is made', async () => {
  mockMic.granted = false;
  await recite();
  await tap('سجّل صوتي');
  expect(seen()).toContain('إذن الميكروفون مرفوض');
  expect(h().recs).toHaveLength(0);
});
