/** «معًا» on the real screens, over a real database and a server of a few lines. */
import { onlineManager } from '@tanstack/react-query';
import { act as step, cleanup, configure, screen } from '@testing-library/react-native';

import type { Social, SocialAsk, SocialReply, Why } from '@/hifz/social/types';
import { files, open, path, settle, tap, type } from './hifz/app';

jest.mock('expo-router', () => new Proxy({}, { get: (_, k) => (jest.requireActual('./hifz/app') as { expoRouter: Record<string | symbol, unknown> }).expoRouter[k] }));
jest.mock('@/hifz/db/open', () => ({
  openHifzDb: (uid: string) => {
    const { files: f } = jest.requireActual('./hifz/app');
    return jest.requireActual('@/hifz/testing/nodeDb').nodeDb((f[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:')));
  },
}));
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), useFonts: () => [true, null] }));
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
jest.mock('@/lib/notifications', () => ({ ensurePermission: async () => 'granted' }));
jest.mock('@/hifz/recording/files', () => ({ folderReady: async () => false, exists: () => false, isPublic: () => false }));
jest.mock('@/hifz/recording/useTake', () => ({ useTake: () => ({ state: '', rec: null, now: () => 0, start: async () => false, stop: async () => {}, save: async () => {}, drop: async () => () => {} }) }));
jest.mock('@/hifz/recording/Player', () => ({ RecPlayer: () => null }));
jest.mock('expo-audio', () => ({}));
jest.mock('@/mushaf/pack', () => {
  const pack = { initPack: async () => {}, activePackUri: () => null, cachedGlyphIndex: () => null, loadGlyphIndex: async () => null, usePackStore: (f: (s: unknown) => unknown) => f({ status: { state: 'none' } }) };
  return { madinahPack: pack, tajweedPack: pack, toMB: () => 0 };
});
let mockGuest = false;
jest.mock('@/hooks/useCurrentUserId', () => ({ useIsGuestNow: () => mockGuest, useCurrentUserId: () => 'u1' }));
jest.mock('@/hooks/useBuddy', () => ({ useMyBuddies: () => ({ data: [{ buddyId: 'p9', displayName: 'زيد الدراسة' }] }) }));
const mockReport = jest.fn();
jest.mock('@/hooks/useReports', () => ({ useReportContent: () => ({ mutate: mockReport }) }));
const mockServer = jest.fn();
jest.mock('@/api/hifz', () => ({ HifzRefused: class extends Error {}, hifzSync: jest.fn(async () => new Promise(() => {})), hifzSocial: (p: unknown) => mockServer(p), searchCompanions: async () => [{ id: 'p2', name: 'عمر الفاروق' }] }));

/* eslint-disable import/first */
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';
import { newId } from '@/hifz/engine/events';
import { weekStart } from '@/hifz/engine/metrics';
import { juzStart, suraStart } from '@/hifz/engine/quran';
import Home from '@/hifz/ui/screens/Home';
import { ChallengeEdit, Challenges, Compare } from '@/hifz/ui/screens/Compare';
import { Companion, CompanionSettings, Invite, SharedGoalNew, TogetherLog } from '@/hifz/ui/screens/Together';
import { doSocial, refreshSocial, startSocial, stopSocial, useSocial } from '@/hifz/social';
import { act, closeHifz, openHifz, useHifz } from '@/hifz/store';
/* eslint-enable import/first */

configure({ defaultIncludeHiddenElements: false });
jest.setTimeout(20_000);
const ROUTES = { '': Home, companion: Companion, 'companion-settings': CompanionSettings, invite: Invite, together: TogetherLog, 'shared-goal': SharedGoalNew, compare: Compare, challenges: Challenges, 'challenge-edit': ChallengeEdit, pick: () => null };
const h = () => useHifz.getState();
const NOW = new Date(2026, 11, 17, 9);
const sec = Math.floor(+NOW / 1000);
let S: Social;
/** What each action was refused with; and all that was asked. */
let no: Partial<Record<string, Why>>;
let asked: SocialAsk[];
const sent = () => asked.flatMap((a) => a.acts).map(({ id: _, ...a }) => a);
const mate = () => ({ c: 'c1', id: 'p2', name: 'عمر الفاروق', ward: 0 as 0 | 1 | 2 | null, days: 0 as number | null, rem: 0, msg: 0 });
const is = (t: string | RegExp) => expect(screen.getByText(t)).toBeTruthy();
const not = (t: string | RegExp) => expect(screen.queryByText(t)).toBeNull();

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: NOW });
  for (const k of Object.keys(files)) delete files[k];
  mockGuest = false;
  mockReport.mockReset();
  onlineManager.setOnline(true);
  closeHifz();
  useHifz.setState({ toast: null });
  await openHifz('u1');
  useHifzFlagsStore.setState({ enabled: true, social: true, pair: false });
  S = { day: h().day, girl: false, prefs: { ward: true, reg: true, nt: {} }, mate: null, in: [], out: [], blocks: [], goals: [], feed: [], cmp: null };
  no = {};
  asked = [];
  mockServer.mockReset().mockImplementation(async (p: SocialAsk): Promise<SocialReply> => {
    asked.push(p);
    for (const a of p.acts) {
      if (no[a.op]) continue;
      if (a.op === 'accept') S = { ...S, mate: mate(), in: [] };
      if (a.op === 'end' || a.op === 'block') S = { ...S, mate: null };
      if (a.op === 'rem') S = { ...S, mate: { ...S.mate!, rem: 1 } };
      if (a.op === 'prefs') S = { ...S, prefs: { ward: !!a.ward, reg: !!a.reg, nt: a.nt as never } };
      if (a.op === 'join') S = { ...S, cmp: { since: h().day, wd: [[0, p.wd]], weeks: [week(null)] } };
      if (a.op === 'leave') S = { ...S, cmp: null };
    }
    return { ...S, done: p.acts.map((a) => [a.id, no[a.op] ?? null]) };
  });
});
const inside = async <T,>(f: () => T | Promise<T>): Promise<T> => {
  let r!: T;
  await step(async () => {
    r = await f();
  });
  return r;
};
const again = () => inside(() => refreshSocial(true));
const online = (on: boolean) => inside(() => onlineManager.setOnline(on));
const week = (L: number[] | null, nw = 0) => ({ w: weekStart(h().day), nw, rv: 0, met: 0, due: 0, L: { nw: L, rv: null, reg: null } });
afterEach(async () => {
  await cleanup();
  stopSocial();
  onlineManager.setOnline(true);
  jest.useRealTimers();
});
const begin = async (at = '', params = {}) => {
  await startSocial('u1');
  return open(ROUTES, at, params);
};

test('the flag off: no «معًا» at all', async () => {
  useHifzFlagsStore.setState({ social: false });
  await open(ROUTES, '', { t: 'tog' });
  expect(screen.queryByRole('tab', { name: 'معًا' })).toBeNull();
  not('المقارنة الأسبوعية');
});

test('a guest: the challenges, and the way to an account', async () => {
  mockGuest = true;
  await open(ROUTES, '', { t: 'tog' });
  is('أنشئ حسابًا');
  is('التحديات');
  not('المقارنة الأسبوعية');
});

test('an invitation: seen in «اليوم», what they will see first, then companions', async () => {
  S.in = [{ c: 'c1', id: 'p2', name: 'عمر الفاروق', at: sec }];
  await begin();
  await tap(/^دعوة من عمر الفاروق/);
  await tap('أقبل');
  is('ماذا يرى عمر؟');
  await tap(/أيام إنجازي/);
  await tap('ابدآ الرفقة');
  expect(sent()).toEqual([{ op: 'prefs', ward: true, reg: false, nt: {} }, { op: 'accept', ref: 'c1' }]);
  expect(path()).toBe('companion');
  is('لم يبدأ بعد');
});

test('inviting: the study companion, or by name; the refusal is said', async () => {
  await begin('invite');
  is('زيد الدراسة');
  no.invite = 'taken';
  await tap('ادعُ زيد الدراسة');
  is('له رفيق قرآن الآن');
  await type('بحث بالاسم', 'عمر');
  await step(async () => void (await jest.advanceTimersByTimeAsync(400)));
  await settle();
  no = {};
  await tap('ادعُ عمر الفاروق');
  expect(sent()).toEqual([{ op: 'invite', to: 'p9' }, { op: 'invite', to: 'p2' }]);
});

test('one gentle reminder, then no more offered', async () => {
  S.mate = mate();
  await begin('companion');
  await tap('ذكّره بلطف');
  expect(sent()).toEqual([{ op: 'rem', c: 'c1' }]);
  is('أُرسل تذكير لطيف');
  not('ذكّره بلطف');
});

test('offline: the last thing known, and words wait for the connection and go once', async () => {
  S.mate = { ...mate(), ward: 2 };
  await begin('companion');
  is('أتم ورده');
  await online(false);
  await settle();
  is(/^دون اتصال/);
  is('غير معروف الآن');
  await tap(/^أرسل كلمة تشجيع/);
  await tap('ثبّتك الله، أحسنت');
  await tap('أرسل');
  expect(sent()).toEqual([]);
  // Invitations and the like do not wait.
  expect(await inside(() => doSocial('invite', { to: 'x' }))).toBe(false);
  // The app is closed and opened again.
  await inside(() => stopSocial());
  await inside(() => startSocial('u1'));
  expect(useSocial.getState().snap?.mate?.name).toBe('عمر الفاروق');
  expect(useSocial.getState().waiting).toHaveLength(1);
  await online(true);
  await again();
  await again();
  await settle();
  expect(sent()).toEqual([{ op: 'msg', c: 'c1', text: 'ثبّتك الله، أحسنت' }]);
  expect(useSocial.getState().waiting).toEqual([]);
});

test('what waited too long is dropped and said, not sent late', async () => {
  S.mate = mate();
  await begin('companion');
  await online(false);
  await inside(() => doSocial('rem', { c: 'c1' }, { days: 0 }));
  jest.setSystemTime(+NOW + 864e5);
  await online(true);
  await again();
  expect(sent()).toEqual([]);
  expect(h().toast?.text).toContain('انتهت مهلة');
});

test('a timeout after the server did it: sent again with the same id', async () => {
  S.mate = mate();
  await begin('companion');
  mockServer.mockImplementationOnce(async (p: SocialAsk) => {
    asked.push(p);
    throw new Error('lost');
  });
  expect(await inside(() => doSocial('msg', { c: 'c1', text: 'أحسنت' }, { days: 1 }))).toBe(true);
  await again();
  const ids = asked.flatMap((a) => a.acts.map((x) => x.id));
  expect([ids.length, new Set(ids).size]).toEqual([2, 1]);
});

test('settings: what he sees, his notifications, and the end', async () => {
  S.mate = mate();
  await begin('', { t: 'tog' });
  await tap(/^عمر الفاروق/);
  await tap('إعدادات الرفقة');
  await tap(/^أنجزتُ وردي/);
  await tap('التذكير بالورد');
  not('طلبات التسميع والمواعيد');
  await tap('إنهاء الرفقة');
  await tap('تأكيد الإنهاء');
  expect(sent()).toEqual([{ op: 'prefs', ward: false, reg: true, nt: {} }, { op: 'prefs', ward: false, reg: true, nt: { rem: false } }, { op: 'end', c: 'c1' }]);
  expect(path()).toBe('');
  is('ادعُ رفيقًا');
});

test('a shared goal: agreed to, or proposed', async () => {
  S.mate = mate();
  S.goals = [{ id: 'g1', mine: false, m: 'each', v: 'new', a: suraStart(66), b: suraStart(67) - 1, days: 7, st: 'ask' }];
  await begin('companion');
  is('حفظ سورة الملك');
  await tap('أوافق');
  await tap('اقترح هدفًا');
  await tap('مراجعة');
  await tap('جزأين');
  await tap('تقتسمانه');
  await tap('أسبوعان');
  is('مراجعة جزأين');
  await tap('أرسله إلى عمر');
  expect(path()).toBe('companion');
  await tap('اقترح هدفًا');
  await tap('مراجعة');
  await tap('مقطع بعينه');
  is('مراجعة الجزء ٣٠');
  await tap('شهر');
  await tap('أرسله إلى عمر');
  expect(sent()).toEqual([
    { op: 'goal_yes', c: 'c1', ref: 'g1' },
    { op: 'goal', c: 'c1', m: 'co', v: 'review', k: 40, days: 14 },
    { op: 'goal', c: 'c1', m: 'each', v: 'review', a: juzStart(29), b: 6235, days: 30 },
  ]);
});

test('a goal the two share: what they did together, and each one’s part', async () => {
  S.mate = mate();
  S.goals = [{ id: 'g1', mine: true, m: 'co', v: 'days', k: 10, days: 14, st: 'on', from: h().day - 2, me: 20, him: 30, all: 50 }];
  await begin('companion');
  is('حفظ أو مراجعة في ١٠ أيام');
  is('٥٠٪');
  S.goals = [{ ...S.goals[0], me: 60, him: 50, all: 100 }];
  await again();
  await settle();
  is(/اكتمل لكما/);
});

test('what passed between the two: an answer, and a report to the administration', async () => {
  S.mate = mate();
  S.feed = [{ id: 'm1', k: 'msg', by: 'him', t: 'أعانك الله', at: sec - 60 }, { id: 's', k: 'start', by: 'sys', at: sec - 90 }];
  await begin('together');
  is('بدأتما رفقة القرآن');
  await tap(/^تفاعل مع/);
  await tap('ثبّتك الله');
  expect(sent()).toEqual([{ op: 'rx', c: 'c1', ref: 'm1', n: 1 }]);
  await tap('إبلاغ عن: أعانك الله');
  await tap('إزعاج');
  expect(mockReport.mock.calls[0][0]).toEqual({ contentType: 'companion', contentId: 'm1', reason: 'إزعاج' });
});

test('the comparison: joined knowingly, small groups show no order, and one leaves at once', async () => {
  await act({ events: [{ id: newId(), day: h().day, kind: 'new', nw: [[suraStart(66), suraStart(67) - 1]], self: 2, edited_at: 0 }] });
  await begin('compare');
  is('بلا أسماء');
  is(/ليست شهادة على الإتقان/);
  await tap('شارك');
  is(/وجهان/);
  is('يظهر ترتيبك بعد أول إنجاز تسجّله هذا الأسبوع.');
  S.cmp = { ...S.cmp!, weeks: [week(null, 2_300_000)] };
  await again();
  await settle();
  is(/مجموعتك صغيرة/);
  S.cmp = { ...S.cmp!, weeks: [week([12, 9, 5, 5, 3, 2, 1, 0, 0], 2_300_000)] };
  await again();
  await settle();
  is('ترتيبك ٣ من ١٠');
  // Those near, not the whole.
  expect(screen.getAllByText('مشارك')).toHaveLength(4);
  await tap('المجموعة كلها');
  expect(screen.getAllByText('مشارك')).toHaveLength(9);
  await tap('المداومة');
  is(/لا خطة لك/);
  await tap('خيارات المقارنة');
  await tap('أوقف مشاركتي');
  expect(sent()).toEqual([{ op: 'join' }, { op: 'leave' }]);
});

test('a challenge counts what is recorded, on the phone alone', async () => {
  await begin('challenges');
  await tap('أنشئ تحديك');
  await tap('جلسات مراجعة');
  is('٥ جلسات مراجعة');
  await tap('حتى تاريخ أختاره');
  await tap('ابدأ التحدي');
  expect(path()).toBe('challenges');
  is(/٠ من ٥ جلسات/);
  await step(() => act({ events: [{ id: newId(), day: h().day, kind: 'review', ks: [[0, 6]], self: 2, edited_at: 0 }] }));
  is(/١ من ٥ جلسات/);
  await tap('الانسحاب من ٥ جلسات مراجعة');
  not(/١ من ٥ جلسات/);
  // What is offered comes from what was done: the rest of the same juz.
  await tap(/^ابدأ: حفظ أو مراجعة/);
  is(/٠ من ٥ أيام|١ من ٥ أيام/);
  expect(sent()).toEqual([]);
});

test('for a woman student: her words', async () => {
  S = { ...S, girl: true, mate: { ...mate(), name: 'مريم', ward: 1 } };
  await begin('companion');
  is('رفيقتك في القرآن');
  is('بدأت وردها');
});

test('reciting together: his request in «اليوم», and a time he proposed, agreed on his page', async () => {
  useHifzFlagsStore.setState({ pair: true });
  const at = sec + 3 * 3600;
  S = { ...S, mate: mate(), pair: { id: 'P1', mine: false, first: true, st: 'ask', left: 300 }, dates: [{ id: 'd1', mine: false, first: true, st: 'ask', at }] };
  await begin();
  is('عمر يطلب التسميع الآن');
  is('يسمّع هو أولًا');
  S = { ...S, pair: null };
  await again();
  is('موعد تسميع من عمر الفاروق');
  await tap(/^موعد تسميع من عمر الفاروق/);
  expect(path()).toBe('companion');
  is('سمّعا معًا');
  await tap(/^أوافق على موعد/);
  expect(sent()).toEqual([{ op: 'date_yes', c: 'c1', ref: 'd1' }]);
});
