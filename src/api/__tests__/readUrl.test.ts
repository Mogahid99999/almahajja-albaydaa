/**
 * The link of a lecture's sound when the server does not accept the session (the owner's phone,
 * 2026-12-27: 48 refusals, every one kept as an empty link, and no lecture played).
 */
const mockInvoke = jest.fn();
const mockRefresh = jest.fn();
const mockSignOut = jest.fn();
jest.mock('@/lib/supabase', () => ({
  LAST_SESSION_KEY: 'last-session',
  AUTH_STORAGE_KEY: 'k',
  supabase: {
    functions: { invoke: (...a: unknown[]) => mockInvoke(...a) },
    auth: {
      refreshSession: (...a: unknown[]) => mockRefresh(...a),
      signOut: (...a: unknown[]) => mockSignOut(...a),
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

/* eslint-disable import/first */
import { signOut } from '../auth';
import { getReadUrl } from '../storage';
/* eslint-enable import/first */

const http = (status: number) => ({ data: null, error: Object.assign(new Error('non-2xx'), { context: { status } }) });
const link = { data: { url: 'https://r2/x.mp3' }, error: null };
beforeEach(() => { mockInvoke.mockReset(); mockRefresh.mockReset(); mockSignOut.mockReset(); mockRefresh.mockResolvedValue({}); mockSignOut.mockResolvedValue({ error: null }); });

it('renews the session and asks again', async () => {
  mockInvoke.mockResolvedValueOnce(http(401)).mockResolvedValueOnce(link);
  expect(await getReadUrl('x.mp3')).toBe('https://r2/x.mp3');
  expect(mockRefresh).toHaveBeenCalledTimes(1);
});

it('is a failure, never an empty link, when the session is over', async () => {
  mockInvoke.mockResolvedValue(http(401));
  await expect(getReadUrl('x.mp3')).rejects.toThrow();
  expect(mockInvoke).toHaveBeenCalledTimes(2);
});

it('a file that may not be read stays «not available», with no renewal', async () => {
  mockInvoke.mockResolvedValue(http(403));
  expect(await getReadUrl('x.mp3')).toBeNull();
  expect(mockRefresh).not.toHaveBeenCalled();
});

it('signing out here leaves the account signed in on his other devices', async () => {
  await signOut();
  expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(mockSignOut).not.toHaveBeenCalledWith();
});
