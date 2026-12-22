/**
 * The 2026-12-14 regression: students «logged out» on their own.
 *
 * Prod showed 216 of 218 re-logins had a server session that was still valid.
 * On a cold start after the 6 h access token expired, getSession() had to
 * refresh over a weak network: it answered `session: null` (or too late), the
 * app showed «ضيف», and ensureSession could swap in the device guest. The
 * account must stay signed in on any network trouble; only a real sign-out (or
 * the auth server rejecting the session) may end it.
 */

const mockStore = new Map<string, string>();
const mockGetSession = jest.fn();
const mockSetSession = jest.fn();
const mockSignInAnonymously = jest.fn();

jest.mock('@/lib/supabase', () => ({
  LAST_SESSION_KEY: 'last-session',
  AUTH_STORAGE_KEY: 'sb-test-auth-token',
  supabase: {
    auth: {
      getSession: (...a: unknown[]) => mockGetSession(...a),
      setSession: (...a: unknown[]) => mockSetSession(...a),
      signInAnonymously: (...a: unknown[]) => mockSignInAnonymously(...a),
      signOut: jest.fn(async () => ({ error: null })),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => void mockStore.set(k, v)),
  removeItem: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import { ensureSession, getCurrentUser, SessionCheckUnreachableError } from '../auth';

const STUDENT = {
  id: 'student-1',
  email: 's@example.com',
  phone: '249900000000',
  is_anonymous: false,
  user_metadata: { role: 'student', display_name: 'طالب' },
};

function storeSession(user: object = STUDENT) {
  mockStore.set(
    'sb-test-auth-token',
    JSON.stringify({ access_token: 'expired', refresh_token: 'r1', expires_at: 1, user }),
  );
}

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
  jest.useRealTimers();
});

test('expired token + failed refresh → still the signed-in student, not a guest', async () => {
  storeSession();
  mockGetSession.mockResolvedValue({
    data: { session: null },
    error: new AuthRetryableFetchError('Network request failed', 0),
  });
  const user = await getCurrentUser();
  expect(user).toMatchObject({ id: 'student-1', isGuest: false, displayName: 'طالب' });
});

test('a refresh slower than the boot gate → the student from disk, at once', async () => {
  jest.useFakeTimers();
  storeSession();
  mockGetSession.mockReturnValue(new Promise(() => {})); // never answers
  const pending = getCurrentUser();
  await jest.advanceTimersByTimeAsync(3_000);
  await expect(pending).resolves.toMatchObject({ id: 'student-1', isGuest: false });
});

test('nothing on disk (a real sign-out) → no user', async () => {
  mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  await expect(getCurrentUser()).resolves.toBeNull();
});

test('primary entry lost + server unreachable → error to retry, never a guest', async () => {
  mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  mockStore.set('last-session', JSON.stringify({ access_token: 'a', refresh_token: 'r' }));
  mockStore.set('device-guest-session', JSON.stringify({ access_token: 'g', refresh_token: 'gr' }));
  mockSetSession.mockResolvedValue({
    data: { session: null, user: null },
    error: new AuthRetryableFetchError('Network request failed', 0),
  });
  await expect(ensureSession()).rejects.toBeInstanceOf(SessionCheckUnreachableError);
  expect(mockSetSession).toHaveBeenCalledTimes(1); // the guest was not restored over it
  expect(mockSignInAnonymously).not.toHaveBeenCalled();
});

test('the server rejecting the last session still falls back to the guest', async () => {
  mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  mockStore.set('last-session', JSON.stringify({ access_token: 'a', refresh_token: 'r' }));
  mockSetSession.mockResolvedValue({
    data: { session: null, user: null },
    error: new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found'),
  });
  mockSignInAnonymously.mockResolvedValue({
    data: { session: { access_token: 'n', refresh_token: 'nr' }, user: { id: 'guest-2' } },
    error: null,
  });
  await expect(ensureSession()).resolves.toMatchObject({ id: 'guest-2', isGuest: true });
});
