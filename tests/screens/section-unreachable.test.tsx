/** A section that cannot be loaded and was never kept: his downloaded lectures of it are shown and open (complaint of 2026-12-26). */
import { fireEvent, render } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockCards = { current: [] as object[] };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/hooks/useDownloads', () => ({ useDownloadedIds: () => ['1'], useDownload: () => ({ status: 'downloaded', progress: 1 }) }));
jest.mock('@/lib/downloads', () => ({ getDownloadedCards: (id: string) => (id === 's1' ? mockCards.current : []) }));
jest.mock('@/lib/audioController', () => ({ preloadLecture: jest.fn(async () => {}) }));
jest.mock('@/components/DownloadButton', () => ({ DownloadButton: () => null }));

/* eslint-disable import/first */
import { SectionUnreachable } from '@/components/section/SectionUnreachable';
/* eslint-enable import/first */

beforeEach(() => { mockPush.mockClear(); mockCards.current = []; });

it('shows and opens what he downloaded of the section', async () => {
  mockCards.current = [{ id: '1', title: 'الدرس الأول', sheikhName: null, durationSec: 60, coverLetter: 'ا', sectionTitle: 'التوحيد' }];
  const { getByText, getByLabelText } = await render(<SectionUnreachable sectionId="s1" gone={false} />);
  expect(getByText('تعذّر تحميل القسم الآن، وهذه محاضراته المحمّلة على جوالك.')).toBeTruthy();
  await fireEvent.press(getByLabelText('الدرس الأول'));
  expect(mockPush).toHaveBeenCalledWith('/player/1');
});

it('says it is the connection, not that the section does not exist', async () => {
  const { getByText, queryByText } = await render(<SectionUnreachable sectionId="s1" gone={false} />);
  expect(getByText('تعذّر تحميل القسم الآن')).toBeTruthy();
  expect(queryByText('القسم غير موجود')).toBeNull();
});

it('says so when the server answered that it is gone', async () => {
  const { getByText } = await render(<SectionUnreachable sectionId="s1" gone />);
  expect(getByText('القسم غير موجود')).toBeTruthy();
});
