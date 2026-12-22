/** The ways in: nothing of them is on any screen until the module is on. */
import { act as ract, fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) }, useRouter: () => ({ push: mockPush }) }));
jest.mock('@/hifz/db/open', () => ({ openHifzDb: async () => jest.requireActual('@/hifz/testing/nodeDb').nodeDb() }));
jest.mock('@/hooks/useCurrentUserId', () => ({ useCurrentUserId: () => 'u1', useIsGuestNow: () => true }));
jest.mock('@/lib/notifications', () => ({ cancelLocalByPrefix: async () => {}, scheduleLocalAt: async () => {} }));
jest.mock('@/hooks/useMiniPlayerPad', () => ({ useMiniPlayerPad: () => 0 }));
jest.mock('@/components/navigation/BottomNavBar', () => ({ BOTTOM_NAV_CLEARANCE: 70 }));
jest.mock('@/mushaf/pack', () => {
  const state = { status: { state: 'ready' } };
  return { initPack: async () => {}, startPackDownload: jest.fn(), usePackStore: Object.assign((f: (s: typeof state) => unknown) => f(state), { getState: () => state }) };
});

/* eslint-disable import/first */
import { DoorsRow } from '@/components/home/DoorsRow';
import { newId } from '@/hifz/engine/events';
import { suraStart } from '@/hifz/engine/quran';
import { template } from '@/hifz/model/wird';
import { act, closeHifz, openHifz, setDoc, setPrefs, useHifz } from '@/hifz/store';
import { HomeWard, MushafRow, ReaderAction } from '@/hifz/ui/Entry';
import { isFocus } from '@/hifz/ui/focus';
import { QuranJourney } from '@/hifz/ui/QuranJourney';
import { useHifzFlagsStore } from '@/stores/hifzFlagsStore';
/* eslint-enable import/first */

const All = () => <><DoorsRow /><HomeWard /><MushafRow /><QuranJourney badges={[]} /><ReaderAction page={582} /></>;
const settle = () => ract(async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); });
const names = () => screen.getAllByRole('button').map((n) => n.props.accessibilityLabel);
beforeEach(async () => {
  await ract(async () => { closeHifz(); useHifzFlagsStore.setState({ enabled: false }); });
});

test('off: the three doors as they were, and no file is opened', async () => {
  await render(<All />);
  await settle();
  expect(names()).toEqual(['مساحة الأسئلة', 'فوائد الدارسين', 'المصحف']);
  expect(useHifz.getState().status).toBe('off');
});
test('on: a fourth door, the mushaf, the journey, the reader; the ward only once there is one', async () => {
  useHifzFlagsStore.setState({ enabled: true });
  await render(<All />);
  await settle();
  expect(names()).toEqual(['مساحة الأسئلة', 'فوائد الدارسين', 'المصحف', 'حفظ القرآن', 'حفظ القرآن ومراجعته، وردك ومحفوظك وخططك', 'حفظ القرآن ومراجعته، وردك ومحفوظك وخططك في مكان واحد', 'احفظ أو راجع']);
  await ract(async () => {
    await act({ events: [{ id: newId(), day: useHifz.getState().day - 60, kind: 'prior', nw: [[suraStart(77), 6235]], self: 2, edited_at: 0 }] });
    const { st } = useHifz.getState();
    await act(setDoc('wird', 'main', template(st, st.rv, 'rev', 'mid')));
  });
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'ابدأ ورد الحفظ' }));
  expect(mockPush.mock.calls.at(-1)[0]).toMatchObject({ pathname: '/(student)/hifz/session' });
  await ract(async () => setPrefs({ onHome: false }));
  await settle();
  expect(screen.queryByRole('button', { name: 'ابدأ ورد الحفظ' })).toBeNull();
});
test('from a page of the mushaf: a session on it, or into what is memorized', async () => {
  useHifzFlagsStore.setState({ enabled: true });
  await openHifz('u1');
  await render(<ReaderAction page={582} />);
  await settle();
  await fireEvent.press(screen.getByRole('button', { name: 'احفظ أو راجع' }));
  expect(names()).toEqual(expect.arrayContaining(['احفظها', 'راجعها', 'سمّعها', 'أحفظها من قبل، أضفها']));
  await fireEvent.press(screen.getByRole('button', { name: 'أحفظها من قبل، أضفها' }));
  await settle();
  expect(useHifz.getState().st.ranges).toMatchObject([{ a: suraStart(77), st: 'kept' }]);
});
test('the app bars leave the screens with their own buttons alone', () => {
  expect(['/hifz/session', '/hifz/pick', '/hifz/exam', '/hifz/cycle-edit'].map(isFocus)).toEqual([true, true, true, true]);
  expect(['/', '/hifz', '/hifz/juz/3', '/hifz/cycle/x', '/mushaf'].map(isFocus)).toEqual([false, false, false, false, false]);
});
