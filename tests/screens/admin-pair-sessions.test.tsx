/**
 * «التسميع المشترك» admin page: the emergency end of every session needs a
 * reason and the word «إنهاء» typed, and a coordinator out of reach is said.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { PairAdmin } from '@/api/hifzPair';

jest.mock('@/components/admin/AdminShell', () => ({ AdminShell: ({ children }: { children: ReactNode }) => children }));
jest.mock('@/hooks/useAdminGuard', () => ({ useAdminOnly: () => 'admin' }));
jest.mock('@/hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({ refreshing: false, onRefresh: () => {} }) }));
jest.mock('@/lib/notify', () => ({ notify: jest.fn() }));
let mockData: PairAdmin | undefined;
const mockMutate = jest.fn();
jest.mock('@/hooks/useHifzPair', () => ({
  usePairAdmin: () => ({ data: mockData, isLoading: false, refetch: () => {} }),
  usePairAdminChange: () => ({ mutate: mockMutate, isPending: false }),
}));

// eslint-disable-next-line import/first
import AdminPairSessions from '../../app/admin/pair-sessions';

const VIEW = { now: 0, why: '', set: { on: true, msg: '', cap: 8, windows: [], big: [] }, cap: 8, cut: 0, on: 3, queue: 1, cpu: 22, reason: '', lecture: false, soon: [], kill: 0 };
beforeEach(() => mockMutate.mockReset());

test('the emergency end: a reason and «إنهاء» typed, or nothing is sent', async () => {
  mockData = { view: VIEW, log: [] };
  await render(<AdminPairSessions />);
  const end = () => screen.getByRole('button', { name: 'أنهِ كل الجلسات' });
  await fireEvent.press(end());
  expect(mockMutate).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('السبب'), 'انقطاع في الخادم');
  await fireEvent.changeText(screen.getByLabelText('التأكيد'), 'نعم');
  await fireEvent.press(end());
  expect(mockMutate).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('التأكيد'), 'إنهاء');
  await fireEvent.press(end());
  expect(mockMutate).toHaveBeenCalledWith({ reason: 'انقطاع في الخادم' }, expect.anything());
});

test('the coordinator out of reach is said, not an empty page', async () => {
  mockData = { error: 'down', log: [] };
  await render(<AdminPairSessions />);
  expect(screen.getByText('تعذّر الوصول إلى منسّق الجلسات')).toBeTruthy();
});
