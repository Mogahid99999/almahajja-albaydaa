/** What the student is told when the streak has broken (0199): any activity within 7 days, not two lessons. */
import { fireEvent, render, screen } from '@testing-library/react-native';

let mockStatus: unknown;
jest.mock('@/hooks/useStreak', () => ({ useStreakStatus: () => ({ data: mockStatus }) }));
jest.mock('@/hooks/useAuth', () => ({ useCurrentUser: () => ({ data: { id: 'u', isGuest: false } }) }));

import { StreakCard } from '@/components/home/StreakCard';
import { StreakDetailCard } from '@/components/journey/StreakDetailCard';

beforeEach(() => {
  mockStatus = { current: 0, todayCounted: false, recoveryAvailable: true, recoveryDaysLeft: 7 };
});

it('the home card says how long is left and that any activity brings it back', async () => {
  await render(<StreakCard />);
  expect(screen.getByText('٧ أيام متبقية')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('كيف أستعيدها؟'));
  expect(screen.getByText(/عُد بأي نشاط خلال المهلة/)).toBeOnTheScreen();
  expect(screen.queryByText(/درسين|الثلاثة/)).toBeNull();
});

it('the journey card says the same', async () => {
  await render(<StreakDetailCard />);
  expect(screen.getByText('يمكنك استعادة مداومتك خلال ٧ أيام بأي نشاط في التطبيق')).toBeOnTheScreen();
});
