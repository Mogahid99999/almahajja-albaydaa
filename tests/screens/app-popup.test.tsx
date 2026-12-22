import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));

jest.mock('@/hooks/useAuth', () => ({ useCurrentUser: () => ({ data: null }) }));
jest.mock('@/stores/liveStore', () => ({ useLiveStore: () => false }));

const mockNext = jest.fn();
const mockDone = jest.fn();
jest.mock('@/api/popups', () => ({
  ...jest.requireActual('@/api/popups'),
  fetchNextPopup: () => mockNext(),
  sendPopupDone: (...a: unknown[]) => mockDone(...a),
  popupImageUrl: async () => null,
}));

import { PopupCard } from '@/components/AppPopup';
import { useAppPopupStore } from '@/stores/appPopupStore';
import { UpdateCheckSheet } from '@/components/settings/UpdateCheckSheet';

const popup = {
  id: 'p1',
  title: 'دورة جديدة',
  body: 'سجّل الآن',
  imagePath: null,
  videoUrl: 'https://youtu.be/abcdefghijk',
  buttons: [
    { label: 'افتح رحلتي', url: '/(student)/journey' },
    { label: 'الموقع', url: 'https://almahajja.app' },
  ],
};

describe('admin popup (0194)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    void AsyncStorage.clear();
    useAppPopupStore.setState({ popup: null });
  });

  it('shows text, video and every button; a button answers with its number and goes where it says', async () => {
    const onAnswer = jest.fn();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await render(<PopupCard popup={popup} onAnswer={onAnswer} />);
    expect(screen.getByText('دورة جديدة')).toBeTruthy();
    expect(screen.getByText('سجّل الآن')).toBeTruthy();
    expect(screen.getByText('شاهد المقطع')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'افتح رحلتي' }));
    expect(onAnswer).toHaveBeenLastCalledWith(1);
    expect(mockPush).toHaveBeenCalledWith('/(student)/journey');

    await fireEvent.press(screen.getByRole('button', { name: 'الموقع' }));
    expect(onAnswer).toHaveBeenLastCalledWith(2);
    expect(open).toHaveBeenCalledWith('https://almahajja.app');

    await fireEvent.press(screen.getByRole('button', { name: 'إغلاق' }));
    expect(onAnswer).toHaveBeenLastCalledWith(0);
    open.mockRestore();
  });

  it('an answer given offline is kept: the popup does not come back, and the answer is sent later', async () => {
    mockNext.mockResolvedValue(popup);
    await useAppPopupStore.getState().check();
    expect(useAppPopupStore.getState().popup?.id).toBe('p1');

    mockDone.mockRejectedValue(new Error('offline'));
    await useAppPopupStore.getState().answer(0);
    expect(useAppPopupStore.getState().popup).toBeNull();

    // Next opening, still offline for the answer: the server still offers it, the phone remembers.
    await useAppPopupStore.getState().check();
    expect(useAppPopupStore.getState().popup).toBeNull();

    // Back online: the kept answer is sent first, then the server has nothing more.
    mockDone.mockReset();
    mockDone.mockResolvedValue(undefined);
    mockNext.mockResolvedValue(null);
    await useAppPopupStore.getState().check();
    expect(mockDone).toHaveBeenCalledWith('p1', 0);
    expect(useAppPopupStore.getState().popup).toBeNull();
  });
});

const mockCheck = jest.fn();
const mockListing = jest.fn();
jest.mock('@/lib/updateCheck', () => ({
  checkForUpdates: () => mockCheck(),
  applyOtaUpdate: jest.fn(async () => true),
}));
jest.mock('@/lib/storeUpdate', () => ({
  installedVersion: '1.2.0',
  openStoreListing: (...a: unknown[]) => mockListing(...a),
}));

describe('«فحص التحديثات»', () => {
  it('nothing new: says so with the installed version', async () => {
    mockCheck.mockResolvedValue({ kind: 'none' });
    await render(<UpdateCheckSheet visible onClose={jest.fn()} />);
    expect(await screen.findByText('أنت على أحدث إصدار')).toBeTruthy();
    expect(screen.getByText('الإصدار 1.2.0')).toBeTruthy();
  });

  it('a new store version: tells the student and the button opens the store', async () => {
    const update = { available: true, storeUrl: null };
    mockCheck.mockResolvedValue({ kind: 'store', update });
    const onClose = jest.fn();
    await render(<UpdateCheckSheet visible onClose={onClose} />);
    expect(await screen.findByText('يتوفر إصدار جديد')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'تحديث من المتجر' }));
    expect(mockListing).toHaveBeenCalledWith(update);
    expect(onClose).toHaveBeenCalled();
  });
});
