/**
 * «بطاقة الاختبار في الرئيسية» (0185, owner 2026-12-14): a quiz the admin pinned
 * shows on Home as a card and opens the quiz directly. Mocked at the hook seam.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { HomeQuiz } from '@/api/quizzes';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const mockQuizzes: { data: HomeQuiz[] | undefined } = { data: undefined };
jest.mock('@/hooks/useHomeQuizzes', () => ({ useHomeQuizzes: () => ({ data: mockQuizzes.data }) }));

import { HomeQuizCard } from '@/components/home/HomeQuizCard';

const quiz = (over: Partial<HomeQuiz> = {}): HomeQuiz => ({
  id: 'q1',
  title: 'اختبار الأصول الثلاثة',
  sectionTitle: 'العقيدة',
  questionCount: 20,
  status: 'none',
  percent: null,
  ...over,
});

beforeEach(() => mockPush.mockReset());

test('shows the pinned quiz and opens it', async () => {
  mockQuizzes.data = [quiz()];
  await render(<HomeQuizCard />);
  expect(screen.getByText('اختبار الأصول الثلاثة')).toBeTruthy();
  expect(screen.getByText('العقيدة · ٢٠ سؤالًا')).toBeTruthy();
  expect(screen.getByText('لم تبدأ بعد')).toBeTruthy();
  await fireEvent.press(screen.getByText('ابدأ الاختبار'));
  expect(mockPush).toHaveBeenCalledWith('/quiz/q1');
});

test('a finished quiz says «أتممته» with the score', async () => {
  mockQuizzes.data = [quiz({ status: 'done', percent: 85 })];
  await render(<HomeQuizCard />);
  expect(screen.getByText('أتممته · ٨٥٪')).toBeTruthy();
  expect(screen.getByText('عرض الاختبار')).toBeTruthy();
});

test('a finished written quiz awaiting grading has no score yet', async () => {
  mockQuizzes.data = [quiz({ status: 'done', percent: null })];
  await render(<HomeQuizCard />);
  expect(screen.getByText('أتممته')).toBeTruthy();
});

test('nothing pinned → no card', async () => {
  mockQuizzes.data = [];
  const { toJSON } = await render(<HomeQuizCard />);
  expect(toJSON()).toBeNull();
});
