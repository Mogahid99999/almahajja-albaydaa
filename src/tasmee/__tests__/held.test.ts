/** «already has a TajweedClient»: an update that restarts the running app must not take the engine from the student (reports 96, 128–142, 2026-12-26). */
import { Platform } from 'react-native';

const mockQl: { hush?: () => void } = {};
jest.mock('../../../modules/quranlab-tasmee', () => ({ get quranLabTasmee() { return mockQl; } }));
const mockReload = jest.fn(async () => {});
jest.mock('expo-updates', () => ({ isEnabled: true, reloadAsync: () => mockReload(), fetchUpdateAsync: async () => ({ isNew: true }), useUpdates: () => ({}) }));
jest.mock('@/hifz/recite/listen', () => ({ useListening: { getState: () => ({ state: 'off' }) } }));
jest.mock('@/stores/liveStore', () => ({ useLiveStore: { getState: () => ({ session: null }) } }));
jest.mock('@/lib/storeUpdate', () => ({ checkStoreUpdate: async () => ({ available: false }) }));

/* eslint-disable import/first */
import { restart } from '@/lib/autoUpdate';
import { applyOtaUpdate } from '@/lib/updateCheck';
import { engineOpened, resetHeld, restartLosesEngine } from '../held';
import { offFor, OFF_REOPEN } from '../useListen';
/* eslint-enable import/first */

const was = Platform.OS;
beforeEach(() => { mockReload.mockClear(); resetHeld(); delete mockQl.hush; Platform.OS = 'android'; });
afterEach(() => { Platform.OS = was; });

it('restarts at once while the engine was not used', async () => {
  await restart('u1');
  expect(mockReload).toHaveBeenCalledTimes(1);
});
it('waits for the next opening once it was used, by itself and by the button', async () => {
  engineOpened();
  await restart('u2');
  expect(await applyOtaUpdate()).toBe('next');
  expect(mockReload).not.toHaveBeenCalled();
});
it('does not wait on the iPhone, nor in a build that keeps the engine', () => {
  engineOpened();
  expect(restartLosesEngine()).toBe(true);
  mockQl.hush = () => {};
  expect(restartLosesEngine()).toBe(false);
  delete mockQl.hush;
  Platform.OS = 'ios';
  expect(restartLosesEngine()).toBe(false);
});
it('tells the student whose engine was already lost how to get it back', () => {
  expect(offFor('This process already has a TajweedClient. — Keep the first client and reuse it, or close it before making another.')).toBe(OFF_REOPEN);
});
