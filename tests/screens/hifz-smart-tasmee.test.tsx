/**
 * The smart تسميع in the session: the app listens, shows words as they are said, stops at a
 * slip, and after «انتهيت» shows its notes. The real session, Done screen and database; the
 * engine's hook in the place of the phone's microphone and model.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { files, labels, open, path, settle, tap } from './hifz/app';

const mockKept = new Map<string, string>();
const mockAi = { available: true };
type MockListen = import('@/tasmee/useListen').Listen;
const mockL: { now: MockListen; bump: () => void; range: [number, number] } = { now: null as never, bump: () => {}, range: [0, 0] };
const mockShare = jest.fn(async (_: Record<string, unknown>) => true);
jest.mock('@/api/tasmeeAi', () => ({ sendTasmeeShare: (r: Record<string, unknown>) => mockShare(r), getTasmeeRemote: async () => null, sendTasmeeTouch: async () => {} }));
jest.mock('@/hooks/useTasmeeAi', () => ({ useTasmeeAi: () => mockAi }));
jest.mock('@/tasmee/useListen', () => ({
  ...jest.requireActual('@/tasmee/useListen'),
  useListen: (a: number, b: number) => {
    const [, set] = jest.requireActual('react').useState(0);
    mockL.bump = () => set((n: number) => n + 1);
    mockL.range = [a, b];
    return mockL.now;
  },
}));
jest.mock('../../modules/quranlab-tasmee', () => ({ quranLabTasmee: null }));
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
  getRecordingPermissionsAsync: async () => ({ granted: mockMic.granted, canAskAgain: false }),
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
    list(): File[] { return [...mockDisk.keys()].filter((k) => k.startsWith(`${this.uri}/`)).map((k) => new File(k)); }
  }
  class File {
    uri: string;
    constructor(...p: (string | Directory)[]) { this.uri = p.map((x) => (typeof x === 'string' ? x : x.uri)).join('/'); }
    get name() { return this.uri.slice(this.uri.lastIndexOf('/') + 1); }
    get exists() { return mockDisk.has(this.uri); }
    get size() { return mockDisk.get(this.uri) ?? 0; }
    delete() { mockDisk.delete(this.uri); mockKept.delete(this.uri); }
    create() { mockDisk.set(this.uri, 0); }
    write(t: string) { mockKept.set(this.uri, t); mockDisk.set(this.uri, t.length); }
    async text() { return mockKept.get(this.uri) ?? ''; }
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
import { suraStart } from '@/hifz/engine/quran';
import { savedOf } from '@/hifz/recording';
import { closeHifz, openHifz, setPrefs, stumbled, useHifz } from '@/hifz/store';
import { startLive, type LiveState } from '@/tasmee/live';
import { OFF_MIC, type TakeResult, type TakeWord } from '@/tasmee/useListen';
import { READY, SHARE, STOPPED } from '@/hifz/ui/listen/texts';
import { COMPLAINT_NOTE } from '@/hifz/ui/listen/ComplaintSheet';
import { OWN, resetRemote } from '@/tasmee/remote';
import { answerShare, resetShare, shareTake, useShare } from '@/tasmee/share';
/* eslint-enable import/first */

jest.setTimeout(30_000);
const ROUTES = { '': Home, pick: Pick, session: Session };
const h = () => useHifz.getState();
const seen = () => screen.getAllByText(/./).map((n) => String(n.props.children)).join(' | ');
const TEXT: string[] = jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/);
/** سورة الناس: 6 ayat. */
const N = suraStart(113);
const WORDS = Array.from({ length: 6 }, (_, i) => TEXT[N + i].split(' ').map((text, w) => ({ g: N + i, w, text }))).flat();
const passage = WORDS.map((w) => ({ ...w, ayah: w.g, forms: [[1]], madd: [] }));
const live = (x: Partial<LiveState> = {}): LiveState => ({ ...startLive(WORDS.length), ...x });
function listenIs(x: Partial<MockListen>) {
  mockL.now = { ...mockL.now, ...x };
}
async function now(x: Partial<MockListen>) {
  listenIs(x);
  await act(async () => mockL.bump());
  await settle();
}
/** A take with a word left out in ayah 2, a likely vowel in ayah 3, and a word revealed in ayah 5. */
function take(over: Record<number, Partial<TakeWord>> = { 5: { mark: 'skipped' }, 9: { mark: 'slip', edits: [{ kind: 'sub', exp: 31, got: 33, at: 1 }] } }, x: Partial<TakeResult> = { slips: [5, 15], peeked: [15] }): TakeResult {
  const words: TakeWord[] = WORDS.map((w) => ({ ...w, mark: 'ok' as const, edits: [], tajweed: [] }));
  for (const [k, v] of Object.entries(over)) Object.assign(words[+k], v);
  return { a: N, b: N + 5, words, slips: [], peeked: [], read: words.length, startMs: words.map((_, k) => k * 900), tokens: Array.from({ length: 40 }, (_, i) => (i === 31 ? 'a' : i === 33 ? 'u' : 'ب')), seconds: 30, ...x };
}
let leaveApp: ((s: string) => void)[] = [];

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 24, 9) });
  leaveApp = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, f) => {
    leaveApp.push(f as (s: string) => void);
    return { remove: () => void (leaveApp = leaveApp.filter((x) => x !== f)) } as never;
  });
  for (const k of Object.keys(files)) delete files[k];
  mockDisk.clear();
  mockKept.clear();
  Object.assign(mockMic, { granted: true, uri: null, on: false, silenced: null });
  Object.assign(mockFolder, { root: null, reachable: true });
  mockAi.available = true;
  mockL.now = {
    phase: 'idle', words: passage, live: live(), progress: null, waiting: false, now: () => 12, startedAt: Date.now(), result: null, offReason: null,
    start: jest.fn(async () => listenIs({ phase: 'on' })), finish: jest.fn(async () => listenIs({ phase: 'done', result: take() })),
    cancel: jest.fn(() => listenIs({ phase: 'idle', result: null, offReason: null, live: live() })), peekWord: jest.fn(), peekAyah: jest.fn(), dispute: jest.fn(),
  };
  closeHifz();
  useHifz.setState({ toast: null });
  await openHifz('u1');
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
  jest.restoreAllMocks();
});
/** Into the تسميع of سورة الناس; `go`: and «ابدأ» pressed, so the app is listening. */
async function recite(go = true) {
  await open(ROUTES);
  // Where the app itself listens the action carries its name; elsewhere it stays «تسميع».
  await tap(mockAi.available ? 'تسميع ذكي' : 'تسميع');
  await tap(/^سورة الناس/);
  await tap('ابدأ التسميع');
  expect(path()).toBe('session');
  await now({});
  if (!go || !mockAi.available) return;
  await tap('ابدأ');
  await now({});
}

test("shows today's record button when the feature is off", async () => {
  mockAi.available = false;
  await recite();
  expect(labels()).toContain('سجّل صوتي');
  expect(seen()).not.toContain('يسمعك الآن');
  expect(mockL.now.start).not.toHaveBeenCalled();
});

test('waits for «ابدأ» before it opens the microphone, with the text hidden', async () => {
  await recite(false);
  expect(mockL.now.start).not.toHaveBeenCalled();
  expect(mockMic.on).toBe(false);
  expect(seen()).toContain(READY);
  expect(READY).toBe('اضغط «ابدأ» حين تستعد، فيسمعك التطبيق ويتابع معك.');
  expect(seen()).not.toContain('يسمعك الآن');
  expect(labels()).toEqual(expect.arrayContaining(['إلغاء', 'ابدأ']));
  expect(labels()).not.toContain('سجّل صوتي');
  // The owner had «سمّع دون استماع» taken out: with listening, the تسميع is the app listening.
  expect(labels()).not.toContain('سمّع دون استماع');
  expect(mockL.now.start).not.toHaveBeenCalled();
});

test('begins by itself when the student chose «مباشرة» in the settings', async () => {
  setPrefs({ listenGo: 'auto' });
  await recite(false);
  expect(mockL.now.start).toHaveBeenCalledTimes(1);
  expect(seen()).toContain('يسمعك الآن');
  expect(labels()).not.toContain('ابدأ');
});

test('after «ابدأ» the app listens, and listening replaces the record button', async () => {
  await recite();
  expect(mockL.now.start).toHaveBeenCalledTimes(1);
  expect(mockL.range).toEqual([N, N + 5]);
  expect(seen()).toContain('يسمعك الآن');
  expect(labels()).toEqual(expect.arrayContaining(['اكشف كلمة', 'اكشف آية', 'انتهيت']));
  expect(labels()).not.toContain('سجّل صوتي');
  // The take is recorded beside the engine, without a word about it.
  expect(mockMic.on).toBe(true);
  expect(seen()).not.toContain('جارٍ التسجيل');
});

test('the model being made ready says so, and can be given up', async () => {
  (mockL.now.start as jest.Mock).mockImplementation(async () => listenIs({ phase: 'preparing', progress: 0.4 }));
  await recite();
  expect(seen()).toContain('جارٍ تجهيز الاستماع…');
  expect(seen()).toContain('٤٠٪');
  expect(labels()).not.toContain('سمّع دون استماع');
  await tap('إلغاء');
  expect(seen()).not.toContain('جارٍ تجهيز الاستماع…');
});

test('a cut download says that it goes on by itself, and he may still recite without it', async () => {
  (mockL.now.start as jest.Mock).mockImplementation(async () => listenIs({ phase: 'preparing', progress: 0.4, waiting: true }));
  await recite();
  expect(seen()).toContain('تعذّر الاتصال الآن. يكمل التنزيل وحده حين يعود.');
  await now({ waiting: false });
  expect(seen()).toContain('٤٠٪');
  await tap('إلغاء');
  expect(seen()).not.toContain('جارٍ تجهيز الاستماع…');
});

test('names the reading it follows while it listens', async () => {
  await recite();
  expect(seen()).toContain('التسميع برواية حفص عن عاصم');
});

test('asks the student to remember the word on a slip', async () => {
  await recite();
  const words = live().words.map((_, k) => (k < 3 ? 'shown' as const : k === 3 ? 'slip' as const : 'hidden' as const));
  await now({ live: live({ words, stuck: 3, next: 3, slips: new Set([3]) }) });
  // By default nothing after the word appears until he reads it.
  expect(seen()).toContain('توقّف: تذكّر الكلمة واقرأ من عندها، أو اكشفها.');
  await act(async () => { setPrefs({ listenHold: false }); });
  expect(seen()).toContain(STOPPED);
  expect(STOPPED).toBe('توقّف قليلًا: تذكّر الكلمة ثم أعد قراءتها، أو اكشفها.');
});

test('a reveal while listening is counted as one', async () => {
  await recite();
  await tap('اكشف كلمة');
  await tap('اكشف آية');
  expect(mockL.now.peekWord).toHaveBeenCalledTimes(1);
  expect(mockL.now.peekAyah).toHaveBeenCalledTimes(1);
  await tap('انتهيت');
  await now({});
  await tap('راجعها في الصفحات');
  await tap('أتممت');
  expect(seen()).toContain('كشفت النص مرتين');
});

test('falls back to manual mode when the microphone is refused', async () => {
  (mockL.now.start as jest.Mock).mockImplementation(async () => listenIs({ phase: 'off', offReason: OFF_MIC }));
  await recite();
  expect(seen()).toContain('لم يُسمح باستخدام الميكروفون، فالتسميع اليدوي متاح كما هو.');
  expect(labels()).toContain('سجّل صوتي');
  expect(seen()).not.toContain('يسمعك الآن');
  expect(mockL.now.start).toHaveBeenCalledTimes(1);
});

test('cancels the take when the session is closed, and keeps nothing of it', async () => {
  await recite();
  await tap('الخروج من الجلسة');
  expect(mockL.now.cancel).toHaveBeenCalled();
  expect(mockMic.on).toBe(false);
  expect(savedOf(h().recs)).toHaveLength(0);
  expect(h().events).toHaveLength(0);
});

test('«إلغاء» shows the text again and stops listening', async () => {
  await recite();
  await tap('إلغاء');
  expect(mockL.now.cancel).toHaveBeenCalled();
  expect(labels()).toContain('سمّع');
  expect(seen()).not.toContain('يسمعك الآن');
});

test('after «انتهيت»: the notes in plain words, then each on its page', async () => {
  await recite();
  await tap('انتهيت');
  expect(mockL.now.finish).toHaveBeenCalledTimes(1);
  await now({});
  expect(seen()).toContain('أتممت التسميع');
  expect(seen()).toContain('أخطاء في الحفظ (٢)');
  expect(seen()).toContain('يُرجَّح خطأ في النطق (١)');
  expect(seen()).toContain('تركتها');
  expect(seen()).toContain('كشفتها');
  // Each note under its ayah, named once.
  expect(seen()).toContain('سورة الناس، الآية ٢');
  expect(seen()).toContain('تنبيه آلي وقد يخطئ؛ فراجع المصحف، واعرض قراءتك على شيخ.');
  await tap('راجعها في الصفحات');
  expect(seen()).toContain('الملاحظة ١ من ٣');
  await tap('الملاحظة التالية');
  await tap('الملاحظة التالية');
  expect(seen()).toContain('الملاحظة ٣ من ٣');
  expect(labels()).toEqual(expect.arrayContaining(['النتيجة', 'أعد التسميع', 'أتممت']));
});

test('explains a word with the AI note, and offers the student his own voice', async () => {
  await recite();
  await tap('انتهيت');
  await now({});
  await tap('راجعها في الصفحات');
  await tap('الملاحظة التالية');
  await tap(/^يُرجَّح خطأ في النطق،/);
  expect(seen()).toMatch(/يُرجَّح أنك/);
  expect(seen()).toContain('فاعرض قراءتك على شيخ');
  expect(seen()).toContain('تنبيه آلي وقد يخطئ؛ فراجع المصحف، واعرض قراءتك على شيخ.');
  expect(labels()).toContain('اسمعها بصوتك');
});

test('hides «اسمعها بصوتك» without a take recording', async () => {
  mockMic.granted = false;
  await recite();
  expect(mockMic.on).toBe(false);
  await tap('انتهيت');
  await now({});
  await tap('راجعها في الصفحات');
  await tap(/^أخطاء في الحفظ،/);
  expect(seen()).toContain('تركتها');
  expect(labels()).not.toContain('اسمعها بصوتك');
  expect(labels()).not.toContain('تسجيلك');
});

test('«أعد التسميع» drops the take and listens again', async () => {
  await recite();
  await tap('انتهيت');
  await now({});
  await tap('أعد التسميع');
  await now({});
  expect(seen()).toContain(READY);
  await tap('ابدأ');
  await now({});
  expect(mockL.now.start).toHaveBeenCalledTimes(2);
  expect(seen()).toContain('يسمعك الآن');
  expect(savedOf(h().recs)).toHaveLength(0);
});

test('«أتممت»: recorded as today, the recording saved, and the notes one press away', async () => {
  await recite();
  await tap('انتهيت');
  await now({});
  await tap('راجعها في الصفحات');
  await tap('أتممت');
  expect(h().events).toHaveLength(1);
  expect(savedOf(h().recs)).toMatchObject([{ event_id: h().events[0].id, state: 'app' }]);
  // Nothing of the take in what is sent to the account.
  expect(JSON.stringify(h().events)).not.toMatch(/slip|peeked|tajweed|startMs/);
  expect([...mockKept.keys()].some((k) => k.includes('tasmee-results'))).toBe(true);
  expect(seen()).toContain('ملاحظات التسميع: ٢ في الحفظ، ١ في النطق');
  await tap('ملاحظات التسميع: ٢ في الحفظ، ١ في النطق');
  expect(seen()).toContain('أخطاء في الحفظ (٢)');
});

test('leaves the rating empty, and adds stumbles only when the student asks', async () => {
  await recite();
  await tap('انتهيت');
  await now({});
  await tap('راجعها في الصفحات');
  await tap('أتممت');
  expect(h().events[0].self ?? 0).toBe(0);
  expect(stumbled(h().docs, N + 1)).toBe(false);
  await tap(/^أضف تفاصيل/);
  await tap('أضف مواضع أخطاء الحفظ إلى تعثّراتي');
  expect(stumbled(h().docs, N + 1)).toBe(true);
  expect(stumbled(h().docs, N + 4)).toBe(true);
  expect(stumbled(h().docs, N + 2)).toBe(false);
  expect(seen()).toContain('أُضيف موضعان إلى تعثّراتك');
  expect(labels()).not.toContain('أضف مواضع أخطاء الحفظ إلى تعثّراتي');
});

test('a clean take: well done, and «تم» records it', async () => {
  (mockL.now.finish as jest.Mock).mockImplementation(async () => listenIs({ phase: 'done', result: take({}, {}) }));
  await recite();
  await tap('انتهيت');
  await now({});
  expect(seen()).toContain('أحسنت، أتممت التسميع');
  expect(seen()).toContain('لم يظهر خطأ في ما قرأت.');
  await tap('تم');
  expect(h().events).toHaveLength(1);
  expect(seen()).toContain('ملاحظات التسميع: لم يظهر خطأ');
});

describe('«ساعدنا في التحسين» والبلاغ', () => {
  const remote = (x = {}) => resetRemote({ ...OWN, id: 3, on: true, ask: true, collect: true, ...x });
  const row = () => mockShare.mock.calls.map(([r]) => r);
  beforeEach(async () => {
    await AsyncStorage.clear();
    resetShare();
    mockShare.mockClear();
    remote();
  });
  afterEach(async () => { await cleanup(); resetRemote(); resetShare(); });

  test('is asked once before the first take, says what goes and what does not, and either answer goes on the same', async () => {
    setPrefs({ listenGo: 'auto' });
    await recite(false);
    expect(seen()).toContain(SHARE.title);
    expect(seen()).toContain(SHARE.sent);
    expect(seen()).toContain('صوتك، ولا اسمك، ولا حسابك.');
    // The take does not begin behind the question.
    expect(mockL.now.start).not.toHaveBeenCalled();
    await tap('لا أشارك');
    expect(useShare.getState().answer).toBe('no');
    await act(async () => { jest.advanceTimersByTime(1000); });
    await now({});
    expect(seen()).not.toContain(SHARE.title);
    expect(mockL.now.start).toHaveBeenCalledTimes(1);
    expect(seen()).toContain('يسمعك الآن');
  });

  test('«أشارك» is kept, and the question does not come again', async () => {
    await recite(false);
    await tap('أشارك');
    expect(useShare.getState().answer).toBe('yes');
    await cleanup();
    closeHifz();
    await openHifz('u1');
    await recite(false);
    expect(seen()).not.toContain(SHARE.title);
  });

  test('withdrawn from the dashboard it is not asked, and its words can be changed there', async () => {
    remote({ ask: false });
    await recite(false);
    expect(seen()).not.toContain(SHARE.title);
    await act(async () => remote({ texts: { title: 'عنوان جديد' } }));
    await settle();
    expect(seen()).toContain('عنوان جديد');
    // What is sent is said by the app itself, whatever the dashboard writes.
    expect(seen()).toContain(SHARE.sent);
  });

  test('«قرأتها صحيحة» at a stop lets the word through', async () => {
    await answerShare(false);
    await recite();
    const words = live().words.map((_, k) => (k < 3 ? 'shown' as const : k === 3 ? 'slip' as const : 'hidden' as const));
    await now({ live: live({ words, stuck: 3, next: 3, slips: new Set([3]) }) });
    await tap('قرأتها صحيحة');
    expect(mockL.now.dispute).toHaveBeenCalledTimes(1);
  });

  test('a complaint from who does not share: chosen, noted, sent once', async () => {
    await answerShare(false);
    await shareTake({ a: N, b: N + 5, ayat: 6, words: 20, stops: 1, x: { v: 1 } });
    await recite();
    await tap('انتهيت');
    await now({});
    await tap('أخطأ التطبيق؟ أخبرنا');
    expect(seen()).toContain(COMPLAINT_NOTE);
    // About the whole take there is no word to have read right; and nothing goes before he chooses.
    expect(labels()).not.toContain('قرأتها صحيحة');
    await expect(tap('أرسل البلاغ')).rejects.toThrow('not there to press');
    expect(labels()).toEqual(expect.arrayContaining(['أوقفني وقراءتي صحيحة', 'أخطأت ولم ينتبه التطبيق', 'ملاحظة التشكيل أو المد غير صحيحة', 'لم يسمعني أو لم يتابع قراءتي', 'أظهر كلمات لم أقرأها بعد', 'صوت التطبيق فتح عليّ خطأً أو في غير وقته', 'علّق التطبيق أو أُغلق']));
    // «مشكلة أخرى» says nothing without words.
    await tap('مشكلة أخرى');
    await expect(tap('أرسل البلاغ')).rejects.toThrow('not there to press');
    await tap('تأخر ظهور الكلمات');
    await tap('أرسل البلاغ');
    await settle();
    expect(row()).toHaveLength(1);
    expect(row()[0]).toMatchObject({ kind: 2, why: 'slow', a: N });
    expect(seen()).toContain('أتممت التسميع');
  });

  test('no complaint is offered when the administration takes no reports', async () => {
    remote({ collect: false });
    await shareTake({ a: N, b: N + 5, ayat: 6, words: 20, stops: 1, x: {} });
    await recite();
    await tap('انتهيت');
    await now({});
    expect(labels()).not.toContain('أخطأ التطبيق؟ أخبرنا');
  });

  test('the feature turned off from the dashboard during a take: the take goes on to its end', async () => {
    await answerShare(false);
    await recite();
    mockAi.available = false;
    await now({});
    expect(seen()).toContain('يسمعك الآن');
    expect(labels()).toContain('انتهيت');
    mockAi.available = true;
  });
});
