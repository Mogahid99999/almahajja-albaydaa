/** The reciter inside a session and in the settings: the real screens, with the phone's files and player in their place. */
import { act, cleanup, fireEvent, screen } from '@testing-library/react-native';

import { files, labels, open, path, tap } from './hifz/app';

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
const mockTajweed = { status: { state: 'idle', total: 68527197 } as object, start: jest.fn() };
jest.mock('@/mushaf/pack', () => {
  const pack = (status: () => object) => ({ initPack: async () => {}, activePackUri: () => null, cachedGlyphIndex: () => null, loadGlyphIndex: async () => null, fetchDownloadSize: async () => null, startPackDownload: () => mockTajweed.start(), stopPackDownload: () => {}, usePackStore: (f: (s: unknown) => unknown) => f({ status: status() }) });
  return { madinahPack: pack(() => ({ state: 'none' })), tajweedPack: pack(() => mockTajweed.status), toMB: (b: number) => Math.ceil(b / 1048576) };
});
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
jest.mock('@/lib/notifications', () => ({ ensurePermission: async () => 'granted' }));
// Recording has its own tests (hifz-recording.test.tsx).
jest.mock('@/hifz/recording/useTake', () => ({ useTake: () => ({ state: '', rec: null, now: () => 0, start: async () => false, stop: async () => {}, save: async () => {}, drop: async () => () => {} }) }));
jest.mock('@/hifz/recording/Player', () => ({ RecPlayer: () => null }));
jest.mock('@/hifz/recording/files', () => ({ folderReady: async () => false, exists: () => false, isPublic: () => false }));
jest.mock('expo-sharing', () => ({ shareAsync: async () => {} }));

jest.mock('@/hifz/recite/files', () => {
  const { create } = jest.requireActual('zustand');
  const { offered, reciterOf } = jest.requireActual('@/hifz/recite/catalog');
  const { pageOf } = jest.requireActual('@/hifz/engine/quran');
  const r = (id: string, name: string) => ({ id, name, riwaya: 'حفص عن عاصم', source: 'EveryAyah.com', version: '1', enabled: true, bytes: 604 * 1048576, index: { bytes: 1, md5: 'x' } });
  const catalog = { v: 1, default: 'one', reciters: [r('one', 'القارئ الأول'), r('two', 'القارئ الثاني')] };
  const useRecite = create(() => ({ catalog, noList: false, kept: {}, job: null }));
  return {
    useRecite, offered, canListen: () => true, goOnDownloading: () => {}, openRecite: async () => {}, indexOf: () => new Promise(() => {}),
    current: (who: string | null) => reciterOf(useRecite.getState().catalog, who),
    pagesOf: (a: number, b: number) => Array.from({ length: pageOf(b) - pageOf(a) + 1 }, (_, i) => pageOf(a) + i),
    bytesOf: (_: unknown, L: number[]) => L.length * 1048576,
    download: jest.fn(), removeKept: jest.fn(), forgetDownload: jest.fn(), stopDownload: jest.fn(), resumeDownload: jest.fn(),
  };
});
jest.mock('@/hifz/recite/listen', () => {
  const { create } = jest.requireActual('zustand');
  const off = { state: 'off', a: -1, b: -1, g: -1, k: 'ayah', at: 1 };
  const useListening = create(() => off);
  return {
    useListening,
    listen: jest.fn((_: unknown, a: number, b: number, g: number) => useListening.setState({ state: 'on', a, b, g })),
    pause: jest.fn(() => useListening.setState({ state: 'paused' })), resume: jest.fn(() => useListening.setState({ state: 'on' })),
    step: jest.fn(), changeHow: jest.fn(), stopListening: jest.fn(() => useListening.setState(off)),
  };
});

/* eslint-disable import/first */
import { suraStart } from '@/hifz/engine/quran';
import * as reciteFiles from '@/hifz/recite/files';
import * as player from '@/hifz/recite/listen';
import { closeHifz, openHifz, useHifz } from '@/hifz/store';
import Home from '@/hifz/ui/screens/Home';
import Pick from '@/hifz/ui/screens/Pick';
import Session from '@/hifz/ui/screens/Session';
import Settings from '@/hifz/ui/screens/Settings';
/* eslint-enable import/first */

jest.setTimeout(20_000);
const ROUTES = { '': Home, pick: Pick, session: Session, settings: Settings };
const h = () => useHifz.getState();
const seen = () => screen.getAllByText(/./).map((n) => String(n.props.children)).join(' | ');
const NAS = suraStart(113);

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date(2026, 11, 17, 9) });
  for (const k of Object.keys(files)) delete files[k];
  closeHifz();
  useHifz.setState({ toast: null });
  await openHifz('u1');
});
afterEach(async () => {
  await cleanup();
  jest.useRealTimers();
});
async function memorize() {
  await open(ROUTES);
  await tap('حفظ');
  await tap(/^سورة الناس/);
  await tap('ابدأ الحفظ');
  expect(path()).toBe('session');
  await tap('استمع');
}

test('heard in the session: where the reciter is, pausing, and the way of repeating kept for the next time', async () => {
  await memorize();
  await tap('تشغيل التلاوة');
  expect(player.listen).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'one' }), NAS, NAS + 5, NAS, expect.objectContaining({ loop: 'none', speed: 1 }));
  await act(async () => void player.useListening.setState({ g: NAS + 2 }));
  expect(seen()).toContain('الناس · آية ٣');
  await tap('إيقاف التلاوة مؤقتًا');
  expect(seen()).toContain('متوقف مؤقتًا');
  await tap('القارئ: القارئ الأول');
  await tap('القارئ الثاني');
  // The list closes by itself, at the same ayah.
  expect(seen()).toContain('الناس · آية ٣');
  await tap('التكرار: لا تكرار');
  await tap('كل آية');
  await tap('بقدر الآية');
  expect(h().prefs.hear).toMatchObject({ who: 'two', loop: 'ayah', gap: 1, n: 5 });
  expect(player.changeHow).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'two' }), expect.objectContaining({ loop: 'ayah' }));
  expect(seen()).toContain('المصدر: EveryAyah.com');
  await tap(/^نزّل هذا المقطع/);
  expect(reciteFiles.download).toHaveBeenLastCalledWith('two', [603]);
});
test('with the listening bar open, pressing a word recites its ayah and hides nothing (owner, 2026-12-20)', async () => {
  await memorize();
  await tap('آية آية');
  const word2 = (jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8') as string).split(/\r?\n/)[NAS].split(' ')[1];
  (player.listen as jest.Mock).mockClear();
  const word = async () => {
    await fireEvent.press(screen.getAllByLabelText(word2)[0]);
    await act(async () => {});
  };
  await word();
  expect(player.listen).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'one' }), NAS, NAS + 5, NAS, expect.objectContaining({ loop: 'none' }));
  expect(screen.queryAllByLabelText('كلمة مخفية')).toHaveLength(0);
  // Without the bar, the same press hides the word as before.
  await tap('استمع');
  await word();
  expect(screen.queryAllByLabelText('كلمة مخفية')).toHaveLength(1);
});
test('listening counts for nothing, and stops when one recites from memory or leaves', async () => {
  await memorize();
  await tap('تشغيل التلاوة');
  await tap('سمّع');
  expect(player.useListening.getState().state).toBe('off');
  expect(labels()).not.toContain('تشغيل التلاوة');
  await tap('الخروج من الجلسة');
  expect(h().events).toHaveLength(0);
});
test('in the settings: a part or the whole is downloaded, and stopped, and taken off the phone', async () => {
  await open(ROUTES, 'settings');
  await tap(/^تلاوة القارئ/);
  await tap('المصحف كله');
  await tap(/^نزّل المصحف كله/);
  expect((reciteFiles.download as jest.Mock).mock.calls.at(-1)![1]).toHaveLength(604);
  await act(async () => void reciteFiles.useRecite.setState({ job: { id: 'one', page: 3, left: 600, total: 604, why: 'live' } }));
  expect(seen()).toContain('توقف التنزيل أثناء المحاضرة المباشرة');
  await act(async () => void reciteFiles.useRecite.setState({ job: null, kept: { one: new Set([0, 1]) } }));
  expect(seen()).toContain('٢ من ٦٠٤ صفحة');
  await tap('احذفها كلها');
  expect(reciteFiles.removeKept).toHaveBeenLastCalledWith('one');
});
