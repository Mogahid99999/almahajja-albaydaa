/** «إرجاع المداومة» on a user's page (0198). */
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockRestore = jest.fn();
const mockUndo = jest.fn();
let mockData: unknown;
jest.mock('@/hooks/useAdminUsers', () => ({
  useAdminStreak: () => ({
    query: { data: mockData, isError: false },
    restore: { mutate: mockRestore, isPending: false },
    undo: { mutate: mockUndo, isPending: false },
  }),
}));

import { StreakRestore } from '@/components/admin/StreakRestore';

const onDone = jest.fn();
const onError = jest.fn();
const show = () => render(<StreakRestore userId="u1" onDone={onDone} onError={onError} />);

beforeEach(() => jest.clearAllMocks());

it('says what the streak will become before bringing a run back, and does nothing until confirmed', async () => {
  mockData = { current: 1, broken: [{ firstDay: '2026-12-08', lastDay: '2026-12-17', days: 10, after: 11 }], restores: [] };
  await show();
  expect(screen.getByText('المداومة الآن: يوم واحد')).toBeOnTheScreen();
  expect(screen.getByText('انقطعت بعد ١٠ أيام')).toBeOnTheScreen();
  expect(screen.getByText('من ٢٠٢٦/١٢/٨ إلى ٢٠٢٦/١٢/١٧')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('إرجاع'));
  expect(mockRestore).not.toHaveBeenCalled();
  expect(screen.getByText(/ستصبح مداومته ١١ يوماً\. أيام الانقطاع لا تُحسب له/)).toBeOnTheScreen();
  await fireEvent.press(screen.getAllByText('إرجاع').at(-1)!);
  expect(mockRestore).toHaveBeenCalledWith('2026-12-17', expect.anything());
  mockRestore.mock.calls[0][1].onSuccess(11);
  expect(onDone).toHaveBeenCalledWith('أُرجعت المداومة، وهي الآن: ١١ يوماً');
});

it('undoes a standing restore, and offers nothing on one already undone', async () => {
  const s = { at: '2026-12-26T09:00:00Z', by: 'المشرف', before: 1, after: 11 };
  mockData = { current: 11, broken: [], restores: [{ ...s, id: 7, undone: false }, { ...s, id: 6, undone: true }] };
  await show();
  expect(screen.getByText('لا مداومة منقطعة في آخر ٩٠ يوماً.')).toBeOnTheScreen();
  expect(screen.getAllByText('إلغاء الإرجاع')).toHaveLength(1);
  await fireEvent.press(screen.getByText('إلغاء الإرجاع'));
  await fireEvent.press(screen.getAllByText('إلغاء الإرجاع').at(-1)!);
  expect(mockUndo).toHaveBeenCalledWith(7, expect.anything());
});
