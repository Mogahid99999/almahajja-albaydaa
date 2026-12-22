/**
 * «القرآن الكريم» (admin): unique users are not counted twice, every number opens its
 * details with the same period, and a student's tab says what is and is not shown.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { QuranOverview, QuranStudent } from '@/api/adminQuran';
import { spanOf } from '@/components/admin/quran/kit';

jest.mock('@/components/admin/AdminShell', () => ({ AdminShell: ({ children }: { children: ReactNode }) => children }));
jest.mock('@/hooks/useAdminGuard', () => ({ useAdminOnly: () => 'admin' }));
jest.mock('@/hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({ refreshing: false, onRefresh: () => {} }) }));
const mockPush = jest.fn();
const mockSetParams = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, setParams: mockSetParams, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
let mockOverview: QuranOverview | undefined;
let mockStudent: QuranStudent | undefined;
const q = (data: unknown) => ({ data, isLoading: false, error: null, refetch: () => {} });
jest.mock('@/hooks/useAdminQuran', () => ({
  useQuranOverview: () => q(mockOverview),
  useQuranStudent: () => q(mockStudent),
  useQuranStudents: () => q({ total: 0, rows: [] }),
  useQuranUsage: () => q(undefined),
  useQuranExams: () => q(undefined),
  useQuranSocial: () => q(undefined),
  useQuranReciters: () => q(undefined),
  useQuranOps: () => q(undefined),
  useQuranContent: () => q(undefined),
  useSetQuranContent: () => ({ mutate: jest.fn() }),
  useSetQuranReciter: () => ({ mutate: jest.fn() }),
  useQuranRefresh: () => async () => {},
}));

// eslint-disable-next-line import/first
import QuranAdmin from '../../app/admin/quran/index';
// eslint-disable-next-line import/first
import { StudentQuran } from '@/components/admin/quran/StudentQuran';

const K = { users: 12, guests: 4, mushaf: 9, hifz: 6, both: 3, opened: 6, used: 5, started: 5, done: 4, examined: 2, listened: 1, paired: 1, new: 5, back: 7, days: 30,
  sessions: 20, memo: 8, revs: 7, tests: 4, random: 1, exams: 6, nw: 40, ks: 300, pairs: 2, pair_min: 30 };
const OVERVIEW: QuranOverview = {
  kpi: K, prev: { ...K, users: 6 }, active: { dau: 3, wau: 7, mau: 12 },
  series: [[20800, 5, 4, 2, 1], [20805, 7, 5, 4, 3]],
  funnel: { opened: 6, started: 5, done: 4, back: 3 },
  feat: { mushaf: [9, 20], opened: [6, 10], started: [5, 9], done: [4, 8], exam: [2, 2], listen: [1, 1], pair: [1, 1] },
  recent: [{ user: 'u1', name: 'سالم', kind: 'new', day: 20805, dur: 300, at: 1, n: 5 }],
  fresh: { now: '2026-12-18T10:00:00Z', last: null },
};

beforeEach(() => {
  mockPush.mockReset();
  mockSetParams.mockReset();
  mockParams = { r: '7', who: 'reg' };
});

test('the period: presets end today (Makkah), and «منذ الإطلاق» sends no start', () => {
  const today = 20805;
  expect(spanOf({ r: '7' }, today)).toMatchObject({ from: '2026-12-12', to: '2026-12-18' });
  expect(spanOf({ r: 'today' }, today)).toMatchObject({ from: '2026-12-18', to: '2026-12-18' });
  expect(spanOf({ r: 'all' }, today).from).toBeUndefined();
  expect(spanOf({ r: 'custom', from: '2026-11-01', to: '2026-11-30' }, today)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
  expect(spanOf({ r: 'custom', from: 'x' }, today).from).toBeUndefined();
});

test('overview: one count of unique users, compared with the period before, and each number opens its list with the same filters', async () => {
  mockOverview = OVERVIEW;
  await render(<QuranAdmin />);
  expect(screen.getByText('مستخدمو القرآن (فريدون)')).toBeTruthy();
  expect(screen.getByText('و٣ استعملوا الاثنين')).toBeTruthy();
  expect(screen.getByText('▲ ١٠٠٪ عن الفترة السابقة')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('مستخدمو المصحف: التفاصيل'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/admin/quran', params: { r: '7', who: 'reg', tab: 'students', seg: 'mushaf' } });
  await fireEvent.press(screen.getByLabelText('جلسات مكتملة: التفاصيل'));
  expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/admin/quran/records', params: { r: '7', who: 'reg', kind: 'session' } });
});

test('the five sections and the filters are in the address', async () => {
  mockOverview = OVERVIEW;
  await render(<QuranAdmin />);
  for (const t of ['نظرة عامة', 'الاستخدام', 'الطلاب', 'الاختبارات', 'التشغيل']) expect(screen.getByRole('button', { name: t })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'الاختبارات' }));
  expect(mockSetParams).toHaveBeenCalledWith(expect.objectContaining({ tab: 'exams' }));
  await fireEvent.press(screen.getByRole('button', { name: 'الزوار' }));
  expect(mockSetParams).toHaveBeenLastCalledWith({ who: 'guest' });
});

test("a student's tab: what they recorded, and the promise of what is never shown", async () => {
  mockStudent = {
    first: 20800, last: 20805, days: 4, days30: 4, lastBy: { mushaf: 20805, opened: 20805, started: 20804, done: 20804, exam: null, listen: null, pair: null },
    mushaf: null, readDays: 2, activity: [], kept: { ayat: 1538, pages: 84, suras: 64, juz: 4, map: Array(114).fill(0) }, weeks: [], counts: { new: [2, 45] },
    plan: { wird: null, cycles: [], goals: 0, ward: null }, exams: { n: 0, avg: null, dur: null, recent: [], shapes: {}, months: [] }, recite: [], pairs: [], companion: null, audio: {},
  };
  await render(<StudentQuran id="u1" />);
  expect(screen.getByText('٢٥٪ من القرآن')).toBeTruthy();
  expect(screen.getByText('لا تُعرض ملاحظاته الخاصة ولا تسجيلاته ولا رسائله مع رفيقه.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('١. الفاتحة: ٠ من ٧ آية'));
  expect(mockPush).toHaveBeenCalledWith('/admin/quran/records?kind=session&user=u1&sura=1&r=all');
});
