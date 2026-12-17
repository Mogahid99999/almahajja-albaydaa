/** «رحلتي مع القرآن» and its badges: on the real store, with a server of a few lines. */
import { onlineManager } from '@tanstack/react-query';
import { act as ract, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useRouter: () => ({ push: mockPush }) }));
const mockFiles: Record<string, unknown> = {};
jest.mock('@/hifz/db/open', () => ({
  openHifzDb: async (uid: string) => jest.requireActual('@/hifz/testing/nodeDb').nodeDb((mockFiles[uid] ??= new (jest.requireActual('node:sqlite').DatabaseSync)(':memory:'))),
}));
let mockGuest = false;
jest.mock('@/hooks/useCurrentUserId', () => ({ useCurrentUserId: () => 'u1', useIsGuestNow: () => mockGuest }));
jest.mock('@/lib/notifications', () => ({ cancelLocalByPrefix: async () => {}, scheduleLocalAt: async () => {} }));
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
/** The account's rows, whichever phone asks; and each claim once. */
const mockRows = new Set<string>();
const mockAward = jest.fn();
jest.mock('@/api/journey', () => ({ awardBadges: (L: { key: string }[]) => mockAward(L) }));
const mockClaims = new Set<string>();
jest.mock('@/api/celebrations', () => ({ tryClaimCelebration: async (k: string) => !mockClaims.has(k) && !!mockClaims.add(k) }));

/* eslint-disable import/first */
import type { Badge } from '@/api/types';
import { BADGES, nearestBadge } from '@/constants/badges';
import { useCelebrationStore } from '@/stores/celebrationStore';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';
import { newId } from '@/hifz/engine/events';
import { checkBadges, noteReading, startBadges, stopBadges, withQuran } from '@/hifz/journey';
import { quranMetrics } from '@/hifz/model/journey';
import { juzSeg } from '@/hifz/model/words';
import { act, closeHifz, openHifz, setDoc, useHifz } from '@/hifz/store';
import { QuranJourney } from '@/hifz/ui/QuranJourney';
/* eslint-enable import/first */

const settle = () => ract(async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); });
const inside = (f: () => Promise<unknown> | void) => ract(async () => { await f(); });
const h = () => useHifz.getState();
const done = (x: object) => inside(() => act({ events: [{ id: newId(), day: h().day, kind: 'review', self: 2, edited_at: 0, ...x } as never] }).then(() => {}));
const text = () => screen.queryAllByText(/./).map((x) => [x.props.children].flat().join('')).join(' | ');
const catalog: Badge[] = BADGES.map((b) => ({ ...b, earned: false, earnedAt: null, progress: 0 }));

beforeEach(async () => {
  for (const k of Object.keys(mockFiles)) delete mockFiles[k];
  mockRows.clear();
  mockClaims.clear();
  mockGuest = false;
  mockAward.mockReset().mockImplementation(async (L: { key: string }[]) => L.filter((b) => !mockRows.has(b.key) && mockRows.add(b.key)));
  await inside(() => {
    stopBadges();
    closeHifz();
    onlineManager.setOnline(true);
    useCelebrationStore.setState({ queue: [], current: null });
    useHifzFlagsStore.setState({ enabled: true });
  });
  await inside(() => openHifz('u1'));
});
afterEach(() => stopBadges());

test('one who only reads sees reading, with no zeros; one who memorizes sees the rest', async () => {
  await render(<QuranJourney badges={[]} />);
  await settle();
  expect(text()).not.toContain('رحلتي مع القرآن');
  await inside(() => noteReading());
  await inside(() => noteReading());
  await settle();
  expect(screen.getByLabelText('أيام القراءة: ١')).toBeTruthy();
  expect(text()).not.toMatch(/جلسات|المسجّل من حفظك|٠/);
  const [a, b] = juzSeg(30);
  await done({ kind: 'new', nw: [[a, b]] });
  await settle();
  expect(screen.getByLabelText(/المسجّل من حفظك: ٢٣ وجهًا، منها جزء كامل/)).toBeTruthy();
  expect(screen.getByLabelText('جلسات الحفظ: ١')).toBeTruthy();
  expect(text()).not.toContain('جلسات المراجعة');
});

test('the latest badge of the Quran, and no other', async () => {
  await done({ kind: 'new', nw: [[0, 6]] });
  const L = catalog.map((b) => (b.key === 'completed_1' ? { ...b, earned: true, earnedAt: '2026-12-01' } : b.key === 'quran_first' ? { ...b, earned: true, earnedAt: '2026-11-01' } : b));
  await render(<QuranJourney badges={L} />);
  await settle();
  expect(text()).toContain('أول جلسة حفظ');
  expect(text()).not.toContain('بداية الطريق');
});

test('a badge is given once: after a sync, again at launch, and on another phone', async () => {
  startBadges('u1');
  await done({ kind: 'new', nw: [[0, 6]] });
  await inside(checkBadges);
  await settle();
  expect([...mockRows]).toEqual(['quran_first']);
  expect(useCelebrationStore.getState().current?.key).toBe('badge:quran_first');
  await inside(checkBadges);
  expect(mockAward).toHaveBeenCalledTimes(1); // known on this phone: not asked again
  // Another phone with the same account and record.
  await inside(() => { stopBadges(); closeHifz(); delete mockFiles.u1; useCelebrationStore.setState({ current: null }); });
  await inside(() => openHifz('u1'));
  startBadges('u1');
  await done({ kind: 'new', nw: [[0, 6]] });
  await inside(checkBadges);
  await settle();
  expect(useCelebrationStore.getState().current).toBeNull();
});

test('offline: shown at once, given when the connection is back', async () => {
  onlineManager.setOnline(false);
  startBadges('u1');
  await done({ kind: 'new', nw: [[0, 6]] });
  await inside(checkBadges);
  expect(mockAward).not.toHaveBeenCalled();
  expect(withQuran(catalog, quranMetrics(h(), 0)).filter((b) => b.earned).map((b) => b.key)).toEqual(['quran_first']);
  onlineManager.setOnline(true);
  // The first attempt is lost on the way.
  mockAward.mockRejectedValueOnce(new Error('lost'));
  await inside(() => checkBadges().catch(() => {}));
  await inside(checkBadges);
  expect([...mockRows]).toEqual(['quran_first']);
});

test('the module off: the badges are what they were', () => {
  const L = withQuran(catalog, null);
  expect(L.some((b) => b.category === 'quran')).toBe(false);
  expect(L).toHaveLength(BADGES.filter((b) => b.category !== 'quran').length);
  expect(nearestBadge(L)).toBeNull();
});

test('the days of the plan are noted as they change, and not before there is a plan', async () => {
  startBadges('u1');
  await inside(checkBadges);
  expect([...h().docs.keys()].some((k) => k.startsWith('week:'))).toBe(false);
  await inside(() => act(setDoc('wird', 'main', { ...h().st.rv, pos: null, posFrom: newId(), nw: { ...h().st.rv.nw, on: true, wd: [6, 1] } })).then(() => {}));
  await inside(checkBadges);
  await inside(checkBadges);
  const L = [...h().docs.values()].filter((d) => d.kind === 'week');
  expect(L.map((d) => [d.key, d.body])).toEqual([[String(h().day), [1, 6]]]);
});
