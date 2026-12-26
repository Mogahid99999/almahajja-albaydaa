/** The version told to the server for the account's page (0201): at once when it changes, and not at every open. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const mockSend = jest.fn();
const mockU = { isEnabled: true, isEmbeddedLaunch: true, createdAt: null as Date | null };
jest.mock('@/api/userApps', () => ({ sendAppHere: (...a: unknown[]) => mockSend(...a) }));
jest.mock('expo-updates', () => ({ get isEnabled() { return mockU.isEnabled; }, get isEmbeddedLaunch() { return mockU.isEmbeddedLaunch; }, get createdAt() { return mockU.createdAt; } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.3.0', android: { versionCode: 27 }, ios: { buildNumber: '30' } } } }));

/* eslint-disable import/first */
import { appLine, updateLine } from '@/components/admin/appLine';
import { tellAppHere } from '../appHere';
/* eslint-enable import/first */

const was = Platform.OS;
beforeEach(async () => { await AsyncStorage.clear(); mockSend.mockReset(); mockSend.mockResolvedValue(undefined); Platform.OS = 'android'; Object.assign(mockU, { isEmbeddedLaunch: true, createdAt: null }); });
afterEach(() => { Platform.OS = was; });

it('tells once what runs, then again when our update starts, and for another account', async () => {
  await tellAppHere('a');
  await tellAppHere('a');
  expect(mockSend).toHaveBeenCalledTimes(1);
  expect(mockSend).toHaveBeenLastCalledWith(expect.objectContaining({ pf: 1, app: '1.3.0', build: 27, upd: null }));
  Object.assign(mockU, { isEmbeddedLaunch: false, createdAt: new Date('2026-12-27T00:50:00Z') });
  await tellAppHere('a');
  expect(mockSend).toHaveBeenLastCalledWith(expect.objectContaining({ upd: '2026-12-27T00:50:00.000Z' }));
  await tellAppHere('b');
  expect(mockSend).toHaveBeenCalledTimes(3);
});

it('is told at the next open when it could not be now, and never without an account', async () => {
  mockSend.mockRejectedValueOnce(new Error('no net'));
  await tellAppHere('a');
  await tellAppHere('a');
  expect(mockSend).toHaveBeenCalledTimes(2);
  await tellAppHere(undefined);
  expect(mockSend).toHaveBeenCalledTimes(2);
});

it('is written plainly in the dashboard', () => {
  const x = { pf: 1 as const, app: '1.3.0', build: 27, os: 36, upd: null, at: '' };
  expect(appLine(x)).toBe('أندرويد ١٫٣٫٠ (٢٧)');
  expect(appLine({ ...x, pf: 2, build: null })).toBe('آيفون ١٫٣٫٠');
  expect(updateLine(x)).toBe('كما في المتجر، دون تحديث بعده');
  expect(updateLine({ ...x, upd: new Date(2026, 11, 27, 13, 5).toISOString() })).toBe('٢٠٢٦/١٢/٢٧ - ١٣:٠٥');
});
