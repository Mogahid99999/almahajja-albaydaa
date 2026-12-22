/**
 * «تثبيت في الرئيسية» (0185, owner 2026-12-14): the admin puts a quiz on Home
 * from the quizzes list, and takes it off again; a pinned quiz says so.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { AdminQuizRow } from '@/api/types';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/components/admin/AdminShell', () => ({
  AdminShell: ({ children }: { children: React.ReactNode }) => children,
}));

let mockQuizzes: AdminQuizRow[] = [];
jest.mock('@/hooks/useQuizzes', () => ({
  useAdminQuizzes: () => ({ data: mockQuizzes, isLoading: false }),
  usePendingGradings: () => ({ data: [] }),
  useDeleteQuiz: () => ({ mutate: jest.fn(), isPending: false }),
  useSetQuizStatus: () => ({ mutate: jest.fn(), isPending: false }),
  useSetQuizAvailability: () => ({ mutate: jest.fn(), isPending: false }),
}));
const mockPin = jest.fn();
jest.mock('@/hooks/useHomeQuizzes', () => ({
  useSetQuizHomePinned: () => ({ mutate: mockPin, isPending: false }),
}));

import AdminQuizzesScreen from '../../app/admin/quizzes';

const quiz = (over: Partial<AdminQuizRow> = {}): AdminQuizRow => ({
  id: 'q1',
  title: 'اختبار الأصول الثلاثة',
  sectionId: 's1',
  sectionTitle: 'العقيدة',
  status: 'published',
  questionCount: 20,
  passScore: 50,
  order: 0,
  updatedAt: '2026-12-14T00:00:00Z',
  availabilityMode: 'open',
  availability: 'open',
  availableFrom: null,
  availableUntil: null,
  homePinned: false,
  ...over,
});

beforeEach(() => mockPin.mockReset());

test('«تثبيت في الرئيسية» pins the quiz', async () => {
  mockQuizzes = [quiz()];
  await render(<AdminQuizzesScreen />);
  await fireEvent.press(screen.getByLabelText('تثبيت في الرئيسية'));
  expect(mockPin).toHaveBeenCalledWith({ quizId: 'q1', pinned: true });
});

test('a pinned quiz shows «في الرئيسية» and can be taken off', async () => {
  mockQuizzes = [quiz({ homePinned: true })];
  await render(<AdminQuizzesScreen />);
  expect(screen.getByText('في الرئيسية')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('إلغاء التثبيت من الرئيسية'));
  expect(mockPin).toHaveBeenCalledWith({ quizId: 'q1', pinned: false });
});
