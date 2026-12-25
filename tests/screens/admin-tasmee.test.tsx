/** «تحسين التسميع الذكي» (admin): the settings are a draft until saved, stopping is one press, and a complaint's word can be exempted. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { TasmeeConfig, TasmeeFull, TasmeeQuality, TasmeeRow, TasmeeSaved } from '@/api/tasmeeAi';

jest.mock('@/components/admin/AdminShell', () => ({ AdminShell: ({ children }: { children: ReactNode }) => children }));
jest.mock('@/hooks/useAdminGuard', () => ({ useAdminOnly: () => 'admin' }));
jest.mock('@/hooks/usePullToRefresh', () => ({ usePullToRefresh: () => ({ refreshing: false, onRefresh: () => {} }) }));
jest.mock('@/hooks/useAdminQuran', () => ({ useQuranRefresh: () => async () => {} }));
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), setParams: jest.fn(), back: jest.fn() }), useLocalSearchParams: () => mockParams }));
jest.mock('@/mushaf/text', () => {
  const text = jest.requireActual('node:fs').readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
  return { useQuranText: () => ({ text, error: false }) };
});
let mockConfigs: TasmeeSaved[] = [];
let mockQuality: TasmeeQuality;
let mockRow: TasmeeRow;
const mockSave = jest.fn();
const mockMark = jest.fn();
const mockQ = (data: unknown) => ({ data, isLoading: false, error: null, refetch: () => {} });
jest.mock('@/hooks/useAdminTasmee', () => ({
  useSmartConfig: () => mockQ(mockConfigs),
  useSmartQuality: () => mockQ(mockQuality),
  useSmartReports: () => mockQ({ total: 1, rows: [mockRow] }),
  useSmartReport: () => mockQ({ ...mockRow, ram: 3000, cfg: 2, x: { heard: 'مَلِكِ', of: { sec: 30, stops: [{ g: 3, w: 0, word: 'مَٰلِكِ', ms: 1, tries: 2, how: 'disputed', heard: 'مَلِكِ' }] } } } as TasmeeFull),
  useSetSmartConfig: () => ({ mutate: mockSave, isPending: false, isError: false }),
  useMarkSmart: () => ({ mutate: mockMark, isPending: false, isError: false }),
}));

// eslint-disable-next-line import/first
import TasmeeAdmin from '../../app/admin/tasmee/index';

const X: TasmeeConfig = { on: true, pct: 100, ask: true, collect: true, lenient: 0, letters: true, madd: true, skip: [], models: [], ram: 0, app: '', texts: {}, off: [] };
const press = async (l: string | RegExp) => fireEvent.press(screen.getByLabelText(l));
beforeEach(() => {
  mockSave.mockClear();
  mockMark.mockClear();
  mockConfigs = [{ id: 9, at: '2026-12-25T10:00:00Z', who: 'مشرف', x: X }, { id: 8, at: '2026-12-24T10:00:00Z', who: null, x: { ...X, on: false, lenient: 2 } }];
  mockQuality = { installs: 3, takes: 10, ayat: 100, words: 900, stops: 12, fails: 1, why: { right: 5, missed: 1 }, state: { new: 6 }, series: [[20812, 100, 12, 5]], worst: [{ g: 3, w: 0, word: 'مَٰلِكِ', n: 4, who: 2 }], phones: [{ model: 'M1', installs: 2, takes: 9, late: 1500, fails: 1, wrong: 4 }], size: 409600 };
  mockRow = { id: 5, at: '2026-12-25T10:00:00Z', inst: 'abcdef12', kind: 2, model: 'M1', os: 34, app: '1.3.0', late: null, a: 0, b: 6, ayat: 7, words: 29, stops: 1, why: 'right', g: 3, w: 0, word: 'مَٰلِكِ', state: 'new', note: null, heard: 'مَلِكِ', said: null };
});

test('الدقة: wrong stops for every fifty ayat, with a warning above the bar', async () => {
  mockParams = { tab: 'quality' };
  await render(<TasmeeAdmin />);
  expect(screen.getByText('٢٫٥')).toBeTruthy();
  expect(screen.getByText(/أكثر من مرة لكل ٥٠ آية/)).toBeTruthy();
  expect(screen.getByText('مَٰلِكِ')).toBeTruthy();
});

test('التحكم: a change is a draft until saved, and says what changed', async () => {
  mockParams = { tab: 'control' };
  await render(<TasmeeAdmin />);
  await press('احفظ وأرسل إلى الجوالات');
  expect(mockSave).not.toHaveBeenCalled();
  await fireEvent(screen.getByLabelText('نافذة «ساعدنا في التحسين»'), 'valueChange', false);
  expect(screen.getByText('النافذة: مسحوبة')).toBeTruthy();
  await press('احفظ وأرسل إلى الجوالات');
  expect(mockSave.mock.calls[0][0]).toEqual({ from: 9, x: { ...X, ask: false } });
});

test('closed on iPhone alone: a setting saved before it existed means open on both', async () => {
  mockParams = { tab: 'control' };
  const { off: _, ...old } = X;
  mockConfigs = [{ id: 9, at: '2026-12-25T10:00:00Z', who: 'مشرف', x: old }];
  await render(<TasmeeAdmin />);
  await fireEvent(screen.getByLabelText('على آيفون'), 'valueChange', false);
  expect(screen.getByText('آيفون: متوقف')).toBeTruthy();
  await press('احفظ وأرسل إلى الجوالات');
  expect(mockSave.mock.calls[0][0]).toEqual({ from: 9, x: { ...X, off: ['ios'] } });
  await fireEvent(screen.getByLabelText('على آيفون'), 'valueChange', true);
  expect(screen.getByText('محفوظ')).toBeTruthy();
});

test('«أوقف الميزة الآن» asks first, and sends only that', async () => {
  mockParams = { tab: 'control' };
  await render(<TasmeeAdmin />);
  await fireEvent(screen.getByLabelText('ملاحظات المد'), 'valueChange', false);
  await press('أوقف الميزة الآن');
  expect(mockSave).not.toHaveBeenCalled();
  await act(async () => { fireEvent.press(screen.getByText('أوقفه الآن')); });
  expect(mockSave.mock.calls[0][0]).toEqual({ from: 9, x: { ...X, on: false } });
});

test('an old setting is put back into the form, then saved as a new one', async () => {
  mockParams = { tab: 'control' };
  await render(<TasmeeAdmin />);
  await fireEvent.press(screen.getByText('أول إعداد'));
  await press('احفظ وأرسل إلى الجوالات');
  expect(mockSave.mock.calls[0][0]).toEqual({ from: 9, x: { ...X, on: false, lenient: 2 } });
});

test('a word is exempted by its sura and ayah, in Arabic digits', async () => {
  mockParams = { tab: 'control' };
  await render(<TasmeeAdmin />);
  await fireEvent.changeText(screen.getByLabelText('رقم السورة'), '١١٤');
  await fireEvent.changeText(screen.getByLabelText('رقم الآية'), '٦');
  const words = screen.getAllByRole('checkbox');
  expect(words).toHaveLength(3);
  await fireEvent.press(words[2]);
  await press('احفظ وأرسل إلى الجوالات');
  expect(mockSave.mock.calls[0][0].x.skip).toEqual([[6235, 2]]);
});

test('البلاغات: what was heard, its judgement, and «لا يتوقف التطبيق عند هذه الكلمة»', async () => {
  mockParams = { tab: 'complaints' };
  await render(<TasmeeAdmin />);
  await fireEvent.press(screen.getAllByText('مَٰلِكِ')[0]);
  expect(screen.getByText('سمع التطبيق: مَلِكِ')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('ملاحظة للفريق'), 'راجعناها');
  await fireEvent.press(screen.getAllByLabelText('خطأ من التطبيق').at(-1)!);
  expect(mockMark).toHaveBeenCalledWith({ id: 5, state: 'app', note: 'راجعناها' });
  await press('لا يتوقف التطبيق عند هذه الكلمة');
  expect(mockSave.mock.calls[0][0]).toEqual({ from: 9, x: { ...X, skip: [[3, 0]] } });
});
