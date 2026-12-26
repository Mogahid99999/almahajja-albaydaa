/**
 * Auth + role.
 *
 * Sign-in is mocked while `USE_MOCK` is true (accepts the two demo accounts and
 * persists a local session), so emulator testing never blocks on email. Password
 * reset always hits REAL Supabase (`resetPasswordForEmail`) — the demo accounts
 * are seeded there (scripts/seed-auth.mjs) so the email actually sends.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';

import { DEMO_ACCOUNTS, USE_MOCK } from '@/config';
import { normalizePhone, phoneLoginCandidates, toInternationalPhone } from '@/lib/phone';
import { AUTH_STORAGE_KEY, LAST_SESSION_KEY, supabase } from '@/lib/supabase';
import type { Gender } from './types';

export type AppRole = 'admin' | 'student' | 'publisher' | 'sheikh';
/**
 * `isGuest` is true for the silent anonymous account every install gets on boot
 * (Supabase anonymous sign-in). It flips to false the moment the user registers
 * (name+email+password linked onto the SAME account — no progress lost). Only
 * رحلتي العلمية is gated on it; browsing/playback/downloads/notifications stay open.
 *
 * `displayName` is the الاسم shown across the app (not the email). It lives in the
 * auth user's `user_metadata` — user-owned, updatable via `updateUser`, and synced
 * across devices — so no extra query and no `profiles` RLS write is needed (the
 * `profiles` table only permits admin writes).
 *
 * `gender` (26.2) is read from the same metadata for instant client access, but
 * the authoritative copy lives in `profiles.gender` (written via the
 * set_own_profile SECURITY DEFINER RPC) — the buddy SQL enforces the gender
 * segregation server-side against profiles, never against metadata.
 */
export type CurrentUser = {
  id: string;
  email: string;
  /** E.164-ish digits only (see {@link normalizePhone}), or null if never set. */
  phone: string | null;
  role: AppRole;
  isGuest: boolean;
  displayName: string | null;
  gender: Gender | null;
};

/**
 * Fallback country code used only where the UI has no country picker (sign-in's
 * combined email-or-phone field — see app/(auth)/sign-in.tsx) and a typed
 * number doesn't already carry one. Every OTHER phone entry point (register,
 * profile phone change, admin create/edit user) has a `PhoneInput` picker
 * (src/components/ui/PhoneInput.tsx) and passes its selection explicitly —
 * guessing the country from digit count/length alone was the bug: a 9-digit
 * Saudi number and a 9-digit Sudanese number are indistinguishable, so a
 * Saudi (or other non-Sudan) sign-up used to silently get "249" prepended to
 * the wrong number.
 */
const DEFAULT_COUNTRY_CODE = '249';

export { normalizePhone };

/**
 * Sync gender/name into `profiles` (SECURITY DEFINER; students may set only
 * these two columns). Best-effort — an auth update must never fail on it; the
 * next profile save retries the sync.
 *
 * supabase.rpc() reports a network failure as a returned `{ error }`, not a
 * throw, so the result is checked and the call retried once — a single blip
 * here used to leave a just-registered student with no name/gender in
 * `profiles` (5 accounts, 2026-09-23→27). Each attempt is time-bounded so a
 * stalled request can't wedge the caller. (Migration 0127 also syncs these
 * server-side at registration, so this is now belt-and-braces.)
 */
async function syncOwnProfile(fields: {
  gender?: Gender;
  displayName?: string;
  oathAccepted?: boolean;
}): Promise<void> {
  const args = {
    ...(fields.gender ? { p_gender: fields.gender } : {}),
    ...(fields.displayName ? { p_display_name: fields.displayName } : {}),
    ...(fields.oathAccepted ? { p_oath_accepted: true } : {}),
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await withAuthTimeout(supabase.rpc('set_own_profile', args));
      if (!error) return;
    } catch {
      // Timed out or threw — retry once, then give up (non-fatal).
    }
  }
}

const MOCK_SESSION_KEY = 'mock-auth-session';

/**
 * Hard ceiling on a single auth network/lock operation. supabase-js serializes
 * every auth call behind an internal lock; if an in-flight auto-refresh (or a
 * racing getSession/onAuthStateChange) stalls on a flaky network while holding
 * that lock, the NEXT call (e.g. signInWithPassword) waits on it FOREVER — the
 * reported "«جارٍ الدخول…» hangs until I Force Stop, as if a previous account
 * never finished". Racing each such call against this timeout guarantees the
 * promise always settles, so the UI re-enables and the user can just retry
 * instead of force-stopping. Generous enough for a slow-but-working connection.
 */
const AUTH_OP_TIMEOUT_MS = 20_000;

/** Pause before the one sign-in retry after a network failure. */
const SIGN_IN_RETRY_DELAY_MS = 800;

/**
 * Reject with a clear Arabic error if `p` hasn't settled within `ms` — used to
 * bound auth calls that can otherwise hang on the GoTrue lock (see above). The
 * underlying operation isn't cancellable, but rejecting frees the UI; a retry
 * finds the lock released (the stalled holder eventually errors out) and works.
 */
function withAuthTimeout<T>(p: PromiseLike<T>, ms = AUTH_OP_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('تعذّر إكمال العملية، تحقّق من اتصالك وحاول مرة أخرى')),
      ms,
    );
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * Device-bound guest (V6 fix): ONE anonymous account per device, ever. Signing
 * out of a registered account used to mint a brand-new anonymous user each
 * time, silently inflating إجمالي الطلاب with phantom "new users". Instead the
 * guest session's tokens are kept here and RESTORED on sign-out, so the same
 * anon uid serves the device for life (cleared only when that uid upgrades to
 * a real account via register, or on reinstall).
 */
const DEVICE_GUEST_KEY = 'device-guest-session';

type StoredGuestSession = { access_token: string; refresh_token: string };

async function storeGuestSession(session: {
  access_token: string;
  refresh_token: string;
} | null): Promise<void> {
  try {
    if (!session) return;
    await AsyncStorage.setItem(
      DEVICE_GUEST_KEY,
      JSON.stringify({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      }),
    );
  } catch {
    // Best-effort — worst case a new guest is created on the next sign-out.
  }
}

async function clearStoredGuestSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DEVICE_GUEST_KEY);
  } catch {
    // Non-fatal.
  }
}

/**
 * Bring the device's guest session back after a sign-out. Returns false when
 * there is nothing valid to restore (caller then creates a fresh guest).
 * SAFETY: if the stored uid has since become a REGISTERED account (register()
 * links in place), restoring it would silently log the user back in — so a
 * non-anonymous restore is discarded and the session dropped again.
 */
async function restoreGuestSession(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(DEVICE_GUEST_KEY);
    if (!raw) return false;
    const stored = JSON.parse(raw) as StoredGuestSession;
    // Bounded (item 9): setSession revalidates the tokens over the network and
    // can stall on a "connected but no internet" cold start. On timeout this
    // throws → the outer catch returns false, and ensureSession falls through to
    // signInAnonymously (also bounded) so the boot mutation always settles.
    const { data, error } = await withAuthTimeout(supabase.auth.setSession(stored));
    if (error || !data.session || !data.user) {
      await clearStoredGuestSession();
      return false;
    }
    if (!(data.user.is_anonymous ?? false)) {
      await clearStoredGuestSession();
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      return false;
    }
    // setSession rotates the tokens — keep the fresh pair for the next cycle.
    await storeGuestSession(data.session);
    return true;
  } catch {
    return false;
  }
}

/**
 * Recover ANY session (guest or registered) this device most recently held,
 * for when the primary GoTrue storage entry has gone missing — see
 * LAST_SESSION_KEY's doc comment in src/lib/supabase.ts for why that happens.
 * Unlike restoreGuestSession, a non-anonymous result is never rejected here:
 * this isn't "logging back in" from scratch, only reusing tokens the device
 * already legitimately held a moment ago — and setSession() itself rejects
 * anything the server no longer honors (revoked/expired), so there's nothing
 * extra to guard against.
 */
type RestoreResult = 'restored' | 'none' | 'rejected' | 'unreachable';

async function restoreLastKnownSession(): Promise<RestoreResult> {
  let stored: StoredGuestSession;
  try {
    const raw = await AsyncStorage.getItem(LAST_SESSION_KEY);
    if (!raw) return 'none';
    stored = JSON.parse(raw) as StoredGuestSession;
  } catch {
    return 'none';
  }
  try {
    // Bounded (item 9): see restoreGuestSession — a stalled network revalidation
    // must not wedge the boot mutation.
    const { data, error } = await withAuthTimeout(supabase.auth.setSession(stored));
    if (!error && data.session && data.user) return 'restored';
    // Only the auth server saying no means the session is gone; a network
    // failure says nothing about it.
    return error && !isAuthRetryableFetchError(error) ? 'rejected' : 'unreachable';
  } catch {
    return 'unreachable'; // timeout
  }
}

/**
 * Thrown by ensureSession when the device's last session could not be checked
 * because the server was unreachable. The session is kept (never replaced by a
 * guest — that read to students as being signed out); SessionGate retries on
 * reconnect / the next foreground.
 */
export class SessionCheckUnreachableError extends Error {
  constructor() {
    super('تعذّر الاتصال بالخادم');
    this.name = 'SessionCheckUnreachableError';
  }
}

// Real accounts (seed scripts, admin-users edge function) always write `role`
// into user_metadata, so this only ever fires for an account created without
// it — safe to default to the least-privileged role.
function fallbackRole(): AppRole {
  return 'student';
}

/** Currently signed-in user (with role), or null. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  if (USE_MOCK) {
    const raw = await AsyncStorage.getItem(MOCK_SESSION_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as CurrentUser;
    return {
      ...u,
      isGuest: u.isGuest ?? false,
      displayName: u.displayName ?? null,
      gender: u.gender ?? null,
      phone: u.phone ?? null,
    };
  }
  // getSession() reads the session from async-storage WITHOUT a network round-trip
  // (unlike getUser(), which validates against the auth server). This is what
  // makes an offline cold start reach Home from the cached session instead of
  // hanging on a network call the device can't complete (V10 Feature D).
  //
  // BUT once the access token has expired (6 h), getSession() must refresh it
  // over the network first: on a slow/failed refresh it answers `session: null`
  // (the session itself stays in storage) or takes longer than the 5 s boot
  // gate. Prod 2026-12-14: 216 of 218 re-logins had a server session that was
  // still valid — the app just showed «ضيف». So never read "no answer" or a
  // network failure as "signed out": fall back to the session on disk. Only an
  // EMPTY storage (a real sign-out, or the server rejecting the refresh, which
  // makes supabase-js delete it) means no user.
  const fromClient = await sessionWithin(SESSION_READ_FALLBACK_MS);
  const u = fromClient ?? (Platform.OS === 'web' ? null : await storedSessionUser());
  if (!u) return null;
  return toCurrentUser(u);
}

type SessionUser = {
  id: string;
  email?: string | null;
  phone?: string | null;
  is_anonymous?: boolean;
  user_metadata?: Record<string, unknown>;
};

/** How long getCurrentUser waits on supabase-js before trusting the session on disk. */
export const SESSION_READ_FALLBACK_MS = 3_000;

/** getSession()'s user, or null when it says "no session", fails, or is late. */
async function sessionWithin(ms: number): Promise<SessionUser | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      supabase.auth.getSession().then(
        (r) => (r.data.session?.user as SessionUser | undefined) ?? null,
        () => null,
      ),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The user of the session supabase-js keeps on disk, even when its access
 * token has expired. supabase-js keeps it there through network failures and
 * deletes it only on a sign-out or a server rejection — so its presence means
 * the account is still signed in on this device.
 */
async function storedSessionUser(): Promise<SessionUser | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const s = (parsed.currentSession ?? parsed) as { user?: SessionUser; refresh_token?: unknown };
    if (!s.user?.id || typeof s.refresh_token !== 'string') return null;
    return s.user;
  } catch {
    return null;
  }
}

function toCurrentUser(u: SessionUser): CurrentUser {
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? null,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) ?? null,
    gender: (u.user_metadata?.gender as Gender) ?? null,
  };
}

/**
 * Single-flight guard for {@link ensureSession}: concurrent callers (the boot
 * mutate racing the reconnect retry in SessionGate, or a sign-out's fresh-guest
 * fallback) share ONE promise instead of each running the check-then-create
 * sequence — two interleaved runs could both see "no session" and each mint an
 * anonymous user, orphaning one server-side (a phantom إجمالي الطلاب row, the
 * exact thing DEVICE_GUEST_KEY exists to prevent).
 */
let ensureSessionInFlight: Promise<CurrentUser | null> | null = null;

/**
 * Count of in-flight DELIBERATE session changes (sign-out, account deletion,
 * ensureSession's own restore attempts). A SIGNED_OUT event emitted while one
 * is running is expected and handled by that caller; any other SIGNED_OUT means
 * supabase-js dropped the session on its own — see {@link onSessionLost}.
 */
let deliberateSessionChanges = 0;

async function deliberately<T>(fn: () => Promise<T>): Promise<T> {
  deliberateSessionChanges++;
  try {
    return await fn();
  } finally {
    deliberateSessionChanges--;
  }
}

/**
 * Fires when the session disappears WITHOUT the user signing out — supabase-js
 * removes it on a non-retryable token-refresh failure (revoked/reused refresh
 * token, e.g. the app was killed mid-rotation). The app used to carry on with
 * its cached "signed-in" user while every request went out anonymous: prod saw
 * 19 Android devices / 150 calls a day rejected (home, section pages, and
 * save_activity — listening progress not syncing) until a force-restart.
 * SessionGate re-runs ensureSession on this (restores the last session or the
 * device guest, else a fresh guest) and refetches. Native only — web is the
 * admin dashboard, where AuthGate sends a signed-out visitor to /sign-in.
 */
export function onSessionLost(cb: () => void): () => void {
  if (USE_MOCK || Platform.OS === 'web') return () => {};
  const { data } = supabase.auth.onAuthStateChange((event) => {
    if (event !== 'SIGNED_OUT' || deliberateSessionChanges > 0) return;
    // Deferred: never call back into supabase.auth from inside its own
    // state-change callback (supabase-js awaits these callbacks).
    setTimeout(cb, 0);
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Guest-first foundation (Task 1). Sign in silently as an anonymous user so every
 * install has a session — Home opens for anyone, and resume/downloads/notifications
 * work because there's a hidden account behind them. The Supabase trigger
 * `handle_new_user` gives the anon uid a `profiles` row (role student), so the
 * new-content fan-out already reaches guests. No-op if a session already exists.
 * Concurrent calls coalesce into one run (see {@link ensureSessionInFlight}).
 */
export function ensureSession(): Promise<CurrentUser | null> {
  if (ensureSessionInFlight) return ensureSessionInFlight;
  ensureSessionInFlight = deliberately(ensureSessionInner).finally(() => {
    ensureSessionInFlight = null;
  });
  return ensureSessionInFlight;
}

/**
 * Boot-path ceiling for the anon sign-in (item 9 — offline cold-start hang).
 * Shorter than {@link AUTH_OP_TIMEOUT_MS}: on a "connected but no internet"
 * cold start the recovery `setSession` / `signInAnonymously` network calls open
 * a socket and then stall with NO error, so the ensureSession mutation would sit
 * pending forever — never settling, so SessionGate's `onReconnect` retry (armed
 * on `ensure.isError`) never gets to arm. Bounding it makes the mutation REJECT
 * fast on a dead connection, which both frees the boot gate and arms the
 * reconnect convergence path. A slow-but-working connection still completes well
 * inside this window.
 */
const ENSURE_SESSION_TIMEOUT_MS = 8_000;

async function ensureSessionInner(): Promise<CurrentUser | null> {
  const existing = await getCurrentUser();
  if (existing) return existing;
  // No live session found. Before minting a BRAND-NEW anonymous user — which
  // would orphan the device's identity (guest OR a registered account) and
  // read to the user as "logged out after updating the app" — try to recover
  // it. The primary Supabase auth-token in storage can get wiped by a failed
  // token refresh (a rotation race, or a transient/offline error right at
  // cold start) even though the session itself was fine; two sidecar copies
  // exist to recover from that:
  //  1. LAST_SESSION_KEY — whatever session (guest or registered) was most
  //     recently valid on this device. Covers a registered account exactly
  //     as well as a guest, since it's just replaying tokens the device
  //     already held.
  //  2. DEVICE_GUEST_KEY — the device's dedicated anon identity, restored
  //     after a deliberate sign-out. Kept as a second try in case (1) is
  //     empty/stale but this device still has its guest sidecar.
  // Only a genuine first install (nothing to restore anywhere) falls through
  // to a new anonymous user.
  if (Platform.OS !== 'web') {
    const recovered = await restoreLastKnownSession();
    if (recovered === 'restored') {
      const user = await getCurrentUser();
      if (user) return user;
    }
    // Never swap the device's last account for a guest on a network failure.
    if (recovered === 'unreachable') throw new SessionCheckUnreachableError();
    const restored = await restoreGuestSession();
    if (restored) {
      const user = await getCurrentUser();
      if (user) return user;
    }
  }
  return signInAnonymously();
}

/** Create the silent anonymous session (or a mock guest in mock mode). */
export async function signInAnonymously(): Promise<CurrentUser> {
  if (USE_MOCK) {
    const user: CurrentUser = {
      id: 'mock-guest',
      email: '',
      phone: null,
      role: 'student',
      isGuest: true,
      displayName: null,
      gender: null,
    };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(user));
    return user;
  }
  // Bounded (item 9): a "connected but no internet" cold start opens the socket
  // and stalls with no error, which would leave the boot mutation pending
  // forever. On timeout this rejects so the mutation settles as an error —
  // SessionGate falls through to the persisted cache and its onReconnect retry
  // re-mints the anon session once real internet returns.
  const { data, error } = await withAuthTimeout(
    supabase.auth.signInAnonymously(),
    ENSURE_SESSION_TIMEOUT_MS,
  );
  if (error) throw error;
  await storeGuestSession(data.session);
  const u = data.user!;
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? null,
    role: 'student',
    isGuest: true,
    displayName: null,
    gender: null,
  };
}

/**
 * Sign in with EITHER an email or a phone number + password — the two share one
 * "البريد الإلكتروني أو رقم الهاتف" field (Task: phone registration). An
 * identifier containing '@' is treated as an email; anything else is
 * normalized to digits and sent as `phone` (Supabase's `signInWithPassword`
 * accepts either field, mutually exclusive).
 */
export async function signIn(
  identifier: string,
  password: string,
  countryCode?: string,
): Promise<CurrentUser> {
  const raw = identifier.trim();
  const isEmail = raw.includes('@');
  const e = isEmail ? raw.toLowerCase() : '';
  if (USE_MOCK) {
    const match = Object.values(DEMO_ACCOUNTS!).find(
      (a) => a.email === e && a.password === password,
    );
    if (!match) throw new Error('بيانات الدخول غير صحيحة');
    const user: CurrentUser = {
      id: `mock-${match.role}`,
      email: e,
      phone: null,
      role: match.role,
      isGuest: false,
      displayName: null,
      gender: null,
    };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(user));
    return user;
  }
  // Capture the guest session's live tokens before it is replaced, so signing
  // out later returns to the SAME device guest instead of minting a new one.
  // Best-effort + bounded: a stalled getSession must not wedge sign-in.
  try {
    const { data: pre } = await withAuthTimeout(supabase.auth.getSession());
    if (pre.session && (pre.session.user.is_anonymous ?? false)) {
      await storeGuestSession(pre.session);
    }
  } catch {
    // Non-fatal — worst case a fresh guest is minted on the next sign-out.
  }
  // Bounded so a stuck GoTrue lock (a stalled auto-refresh holding it) can't
  // hang «جارٍ الدخول…» forever — on timeout this rejects and the button
  // re-enables for a retry instead of forcing the user to Force Stop the app.
  const credentials = isEmail
    ? [{ email: e, password }]
    : phoneLoginCandidates(raw, countryCode).map((phone) => ({ phone, password }));
  let result = await withAuthTimeout(supabase.auth.signInWithPassword(credentials[0]));
  // A network failure right after a long background is usually a dead pooled
  // connection (2026-11-15): one quiet retry on a fresh one before showing
  // «تعذّر الاتصال بالخادم».
  if (isAuthRetryableFetchError(result.error)) {
    await new Promise((r) => setTimeout(r, SIGN_IN_RETRY_DELAY_MS));
    result = await withAuthTimeout(supabase.auth.signInWithPassword(credentials[0]));
  }
  // Only a wrong-credentials answer moves on to the next stored form.
  for (const next of credentials.slice(1)) {
    if (result.error?.code !== 'invalid_credentials') break;
    result = await withAuthTimeout(supabase.auth.signInWithPassword(next));
  }
  const { data, error } = result;
  if (error) throw error;
  const u = data.user!;
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: u.email ?? e,
    phone: u.phone ?? null,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) ?? null,
    gender: (u.user_metadata?.gender as Gender) ?? null,
  };
}

/**
 * Register (Task 2, extended for phone registration): link name + phone
 * (required) + password onto the CURRENT anonymous account so no progress is
 * lost — same auth uid, so all `user_lecture_progress` rows carry over and
 * start syncing across devices. Email is now OPTIONAL — set in a second,
 * separate step so a missing/invalid email never blocks the phone+password
 * linking. `is_anonymous` flips to false immediately: phone confirmation is
 * disabled project-wide (`sms_autoconfirm`) so no OTP is ever sent for the
 * phone.
 *
 * Email OTP is DISABLED for now (was burning the free Resend quota — see
 * the `register-set-email` edge function below): setting the email straight
 * onto this already-linked account via the client `updateUser({ email })`
 * call is Supabase's "secure email CHANGE" flow (distinct from initial-signup
 * confirmation), which sends a confirmation code to the address with no step
 * in the UI that ever asks the user to enter it. The `register-set-email`
 * edge function sets the email via the service role instead
 * (`email_confirm: true`), so it's saved + visible in the admin panel
 * immediately without any mail being sent. To re-enable OTP verification,
 * restore the commented call below AND add a verify step to the register UI.
 */
/**
 * Attach an email to the caller's own account via the `register-set-email`
 * edge function — service role + `email_confirm: true`, so it lands in
 * auth.users.email immediately with NO confirmation mail and NO OTP for the
 * user to enter (see the register() docstring above for why the direct client
 * `updateUser({ email })` call is avoided).
 *
 * Retries once: a single transient network blip here previously lost the email
 * silently for good — the biggest cause of "email not saved". A second attempt
 * costs nothing and rescues the common flaky-network case. Returns the error on
 * failure (null on success) so the caller decides whether it's fatal (iOS: the
 * email is the sole identifier) or best-effort (Android: phone is the identifier).
 */
async function setRegistrationEmail(email: string): Promise<Error | null> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    // Edge-function calls aren't bounded by the client-wide fetch timeout
    // (see src/lib/supabase.ts), so bound this one here — registration must
    // never sit on «جارٍ التسجيل…» waiting on a stalled request.
    const { error } = await withAuthTimeout(
      supabase.functions.invoke('register-set-email', { body: { email } }),
    )
      .then((r) => ({ error: r.error as Error | null }))
      .catch((err) => ({ error: err as Error }));
    if (!error) return null;
    lastErr = error;
  }
  return lastErr;
}

/** International form of a number being set on this account, or a clear refusal. */
async function checkedInternationalPhone(phone: string, countryCode: string): Promise<string> {
  const international = toInternationalPhone(phone, countryCode);
  if (!international) throw new Error('رقم الهاتف غير صحيح لهذه الدولة.');
  if (USE_MOCK) return international;
  // Best-effort for the wording: the database trigger is what enforces it.
  const { data, error } = await supabase.rpc('phone_registration_conflict', { p_phone: international });
  if (!error && data === true) throw new Error('هذا الرقم مسجّل في حساب آخر.');
  return international;
}

/**
 * register() links onto the CURRENT guest, so it needs one. When the boot guest
 * sign-in failed on a weak connection the app opens with no session and retries
 * only on reconnect or on return to the foreground — never while the student
 * fills the form. updateUser then failed locally («Auth session missing!», no
 * request) and every press showed «تعذّر إتمام العملية» (2026-11-17, 27 attempts
 * from Khartoum in 20 minutes). Get the guest here: the device's own guest, else
 * a fresh anonymous one. Never LAST_SESSION_KEY — it may hold a REGISTERED
 * account, whose phone and password this registration would overwrite.
 */
async function ensureGuestForRegistration(): Promise<void> {
  // A boot/foreground ensureSession already running might be about to land one.
  if (ensureSessionInFlight) await ensureSessionInFlight.catch(() => null);
  const { data, error } = await withAuthTimeout(supabase.auth.getSession());
  // A stored session whose refresh failed (offline): retrying later keeps the
  // same guest; minting a new one now would orphan its progress.
  if (error) throw error;
  if (data.session) return;
  await deliberately(async () => {
    if (await restoreGuestSession()) return;
    await signInAnonymously();
  });
}

export async function register(
  name: string,
  phone: string,
  countryCode: string,
  email: string,
  password: string,
  gender: Gender | null,
): Promise<CurrentUser> {
  if (!USE_MOCK) await ensureGuestForRegistration();
  // iOS omits phone (email is the identifier) and gender (captured later). An
  // empty phone normalizes to "" — skip the phone field entirely in that case
  // so the account is linked by email+password alone.
  const p = phone.trim() ? await checkedInternationalPhone(phone, countryCode) : '';
  const e = email.trim().toLowerCase();
  const display = name.trim();
  if (USE_MOCK) {
    const user: CurrentUser = {
      id: 'mock-guest',
      email: e,
      phone: p || null,
      role: 'student',
      isGuest: false,
      displayName: display || null,
      gender,
    };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(user));
    return user;
  }
  // `data` (user_metadata) only carries gender when it was actually collected
  // (Android) — an iOS account has no gender until a scoped feature prompts for
  // it.
  const meta: Record<string, string> = { display_name: display };
  if (gender) meta.gender = gender;

  let savedEmail = '';
  // ORDER MATTERS on the email-only (iOS, no-phone) path. GoTrue refuses to set
  // a password on an anonymous user that still has NO email and NO phone
  // ("Updating password of an anonymous user without an email or phone is not
  // allowed") — the request even surfaced as a bogus "weak password" error
  // because the message contains the word "password". So when there's no phone,
  // the email (the sole identifier) MUST be attached to the anonymous account
  // BEFORE the password update, not after. Android sends the phone inline with
  // the password below, so its identifier is present and the email stays a
  // best-effort step afterwards.
  if (!p && e) {
    // No phone → email is the ONLY identifier. Attach it first, and if it
    // doesn't save, fail hard: without it the password update below would be
    // rejected AND the account would be unreachable afterwards.
    const emailErr = await setRegistrationEmail(e);
    if (emailErr) throw emailErr;
    savedEmail = e;
  }

  // Bounded like signIn (see withAuthTimeout): on a weak signal this request
  // could hang forever and the button sat on «جارٍ التسجيل…» with the account
  // never created (2026-09-27 report). On timeout the user gets an Arabic
  // error and can simply retry — updateUser on the same guest uid with the
  // same phone is idempotent, even if the first attempt did land server-side.
  const { data, error } = await withAuthTimeout(
    supabase.auth.updateUser({
      ...(p ? { phone: p } : {}),
      password,
      data: meta,
    }),
  );
  if (error) throw error;
  let u = data.user;

  if (p && e) {
    // Android (phone is the identifier): email is OPTIONAL, so it's set after
    // the phone+password link and a failed save is observable-but-non-fatal —
    // it surfaces in logs/telemetry so a systemic problem (function down, env
    // drift) can be caught instead of silently accumulating email-less accounts.
    const emailErr = await setRegistrationEmail(e);
    if (!emailErr) {
      savedEmail = e;
    } else {
      console.warn('[register] email save failed (best-effort):', emailErr?.message);
    }
  }
  // updateUser() links the account but keeps the access token minted while this
  // uid was a guest, and that token's `is_anonymous` claim stays TRUE until the
  // next auto-refresh (up to the 1 h token lifetime). Anything that trusts the
  // claim then treats the brand-new student as a guest — ask_question refused
  // 4 real students «يلزم إنشاء حساب لطرح سؤال» minutes after they registered.
  // 0125 moved the server's own checks to auth.users; refreshing here keeps the
  // token itself honest too. Best-effort and bounded: a stalled GoTrue lock
  // must never wedge registration (see withAuthTimeout).
  try {
    await withAuthTimeout(supabase.auth.refreshSession());
  } catch {
    // Non-fatal — the regular auto-refresh catches up within the hour, and the
    // server no longer relies on the claim for its guest gates anyway.
  }
  // This uid is no longer a guest — restoring its stored tokens after a
  // sign-out would silently log back into the registered account.
  await clearStoredGuestSession();
  await syncOwnProfile({
    ...(gender ? { gender } : {}),
    displayName: display,
    oathAccepted: true,
  });
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: savedEmail || u.email || '',
    phone: u.phone ?? p,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) || display || null,
    gender: (u.user_metadata?.gender as Gender) ?? gender,
  };
}

/**
 * Edit the profile (Task 2): update the display name and/or gender of the
 * signed-in account (both live in `user_metadata`, synced into `profiles` for
 * the buddy SQL). Email is NOT handled here — see {@link requestEmailChange}.
 */
export async function updateProfile(fields: {
  displayName?: string;
  gender?: Gender;
}): Promise<CurrentUser> {
  if (USE_MOCK) {
    const raw = await AsyncStorage.getItem(MOCK_SESSION_KEY);
    const cur = raw ? (JSON.parse(raw) as CurrentUser) : null;
    if (!cur) throw new Error('لا يوجد حساب');
    const next: CurrentUser = {
      ...cur,
      displayName: fields.displayName !== undefined ? fields.displayName.trim() || null : cur.displayName,
      gender: fields.gender ?? cur.gender,
    };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(next));
    return next;
  }
  const meta: Record<string, string> = {};
  if (fields.displayName !== undefined) meta.display_name = fields.displayName.trim();
  if (fields.gender !== undefined) meta.gender = fields.gender;
  const { data, error } = await supabase.auth.updateUser(
    Object.keys(meta).length ? { data: meta } : {},
  );
  if (error) throw error;
  if (fields.displayName !== undefined || fields.gender !== undefined) {
    await syncOwnProfile({ gender: fields.gender, displayName: fields.displayName });
  }
  const u = data.user;
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? null,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) ?? null,
    gender: (u.user_metadata?.gender as Gender) ?? null,
  };
}

/**
 * Step 1 of the self-service email add/change: send a confirmation code to
 * the NEW address. Only takes effect once {@link verifyEmailChange} succeeds
 * (project has `mailer_secure_email_change_enabled=true` + a custom
 * `email_change` template rendering `{{ .Token }}`, mirroring the recovery
 * OTP-code flow) — required because email is now the password-recovery
 * channel for phone-registered accounts too, so an unverified typo must never
 * silently become it.
 */
export async function requestEmailChange(email: string): Promise<void> {
  if (USE_MOCK) return;
  const { error } = await supabase.auth.updateUser({ email: email.trim().toLowerCase() });
  if (error) throw error;
}

/**
 * Step 2: verify the 6-digit code sent to the new address, completing the
 * email change. Mirrors {@link verifyPasswordResetCode}'s shape exactly.
 */
export async function verifyEmailChange(email: string, code: string): Promise<CurrentUser> {
  if (USE_MOCK) {
    const raw = await AsyncStorage.getItem(MOCK_SESSION_KEY);
    const cur = raw ? (JSON.parse(raw) as CurrentUser) : null;
    if (!cur) throw new Error('لا يوجد حساب');
    const next: CurrentUser = { ...cur, email: email.trim().toLowerCase() };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(next));
    return next;
  }
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type: 'email_change',
  });
  if (error) throw error;
  const u = data.user!;
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? null,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) ?? null,
    gender: (u.user_metadata?.gender as Gender) ?? null,
  };
}

/**
 * Sign out of the registered account and (on native) return to the device's
 * guest session. Restoring — instead of creating a new anonymous user every
 * time — keeps إجمالي الطلاب honest: one guest per device, ever.
 * Returns the restored guest, or null when there is none (web, or nothing to
 * restore — the caller then boots a fresh guest via ensureSession).
 */
export async function signOut(): Promise<CurrentUser | null> {
  if (USE_MOCK) {
    await AsyncStorage.removeItem(MOCK_SESSION_KEY);
    return null;
  }
  return deliberately(signOutInner);
}

async function signOutInner(): Promise<CurrentUser | null> {
  // The sign-out revokes server-side but fails on a network hiccup or a
  // stale refresh token — which used to leave the button visibly dead. Fall
  // back to clearing the LOCAL session so signing out always takes effect.
  // Bounded so a stalled server revoke (or a stuck GoTrue lock) can't hang the
  // sign-out spinner forever — on timeout we still guarantee a LOCAL sign-out,
  // which is what actually returns the app to the guest session.
  try {
    // This device only. The default ends the account's sessions everywhere: signing out on one phone
    // left the student's other phone rejected by the server, with no lecture playing (2026-12-27).
    const { error } = await withAuthTimeout(supabase.auth.signOut({ scope: 'local' }));
    if (error) throw error;
  } catch {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }
  // The account the user just left must never be "recovered" by ensureSession.
  await AsyncStorage.removeItem(LAST_SESSION_KEY).catch(() => {});
  // Web is the staff dashboard — no guest sessions there.
  if (Platform.OS === 'web') return null;
  const restored = await restoreGuestSession();
  if (!restored) return null;
  return getCurrentUser();
}

/**
 * Ban enforcement (admin «حظر»): GoTrue rejects a banned account on the /user
 * endpoint even while its access token is still unexpired, so a server-side
 * validation on app-foreground catches a ban within seconds instead of
 * waiting for the next token refresh. When the session turns out banned (or
 * the account was deleted), it is signed out exactly like a manual sign-out —
 * on native the device's guest session is restored so the app keeps working
 * as a guest. Network failures never sign anyone out (offline must stay
 * usable). Returns `{ banned: false }` when the session is fine.
 */
export async function checkBannedAndSignOut(): Promise<{
  banned: boolean;
  user: CurrentUser | null;
}> {
  if (USE_MOCK) return { banned: false, user: null };
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { banned: false, user: null };
  // Bounded: this runs on every app-foreground and holds the GoTrue auth lock
  // while it validates. If it stalls on a flaky network, an unbounded wait here
  // keeps the lock and can hang a concurrent sign-in tap («جارٍ الدخول…»). On
  // timeout we treat the session as fine (fail-open, same as a network error).
  let error: unknown = null;
  try {
    ({ error } = await withAuthTimeout(supabase.auth.getUser()));
  } catch {
    return { banned: false, user: null };
  }
  if (!error) return { banned: false, user: null };
  const status = (error as { status?: number }).status ?? 0;
  const code = (error as { code?: string }).code ?? '';
  if (code === 'user_banned' || code === 'user_not_found' || status === 403) {
    const user = await signOut();
    return { banned: true, user };
  }
  return { banned: false, user: null };
}

/**
 * Permanently delete the signed-in account (App Store Guideline 5.1.1(v)).
 * The `delete-account` Edge Function verifies the caller's JWT and removes
 * their own auth.users row with the service role — every personal table
 * cascades off it (see the function header), so progress, notes, prefs,
 * push tokens and the rest go with the account in one server-side delete.
 * Afterwards the dead session is dropped locally and (on native) the device's
 * guest session is restored, mirroring {@link signOut} — the app keeps working
 * as a guest. Returns the restored guest, or null when a fresh one is needed.
 */
export async function deleteAccount(): Promise<CurrentUser | null> {
  if (USE_MOCK) {
    await AsyncStorage.removeItem(MOCK_SESSION_KEY);
    return null;
  }
  return deliberately(async () => {
    const { error } = await supabase.functions.invoke('delete-account');
    if (error) throw error;
    // The account no longer exists server-side — only a local sign-out applies.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    await AsyncStorage.removeItem(LAST_SESSION_KEY).catch(() => {});
    if (Platform.OS === 'web') return null;
    const restored = await restoreGuestSession();
    if (!restored) return null;
    return getCurrentUser();
  });
}

/**
 * Send a password-reset email (always real Supabase). The recovery email is an
 * OTP CODE, not a link (Supabase recovery template renders `{{ .Token }}`), so
 * the flow is identical on native and web — no deep link / recovery redirect.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
  if (error) throw error;
}

/**
 * Verify the 6-digit code from the reset email. On success Supabase establishes
 * a short-lived recovery session for that account, which updatePassword then
 * writes against.
 */
export async function verifyPasswordResetCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type: 'recovery',
  });
  if (error) throw error;
}

/** Set a new password (runs against the recovery session from verifyOtp). */
export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/**
 * Change password (signed-in user): requires the CURRENT password first — the
 * session alone isn't treated as sufficient proof here (unlike the admin's
 * "set new password with no old" action), so this re-authenticates with
 * whatever identifier the account has (email or phone, whichever exists) +
 * the typed current password before writing the new one. Re-signing in as
 * the SAME already-authenticated uid is a normal Supabase re-auth pattern —
 * it just refreshes the session, no destructive side effect.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  if (USE_MOCK) {
    return updatePassword(newPassword);
  }
  const { data } = await supabase.auth.getUser();
  const u = data.user;
  if (!u) throw new Error('لا يوجد حساب');
  const { error: verifyError } = u.email
    ? await supabase.auth.signInWithPassword({ email: u.email, password: currentPassword })
    : await supabase.auth.signInWithPassword({ phone: u.phone ?? '', password: currentPassword });
  if (verifyError) throw new Error('كلمة المرور الحالية غير صحيحة');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/**
 * Self-service phone change — UNLIKE email, this is a single instant step: no
 * OTP is ever sent (project has `sms_autoconfirm` on), so the user can change
 * their own phone freely. Mirrors the admin's phone edit but from the client
 * with the user's own session instead of the service role.
 */
export async function changePhone(phone: string, countryCode: string): Promise<CurrentUser> {
  if (USE_MOCK) {
    const raw = await AsyncStorage.getItem(MOCK_SESSION_KEY);
    const cur = raw ? (JSON.parse(raw) as CurrentUser) : null;
    if (!cur) throw new Error('لا يوجد حساب');
    const next: CurrentUser = { ...cur, phone: toInternationalPhone(phone, countryCode) };
    await AsyncStorage.setItem(MOCK_SESSION_KEY, JSON.stringify(next));
    return next;
  }
  const { data, error } = await supabase.auth.updateUser({
    phone: await checkedInternationalPhone(phone, countryCode),
  });
  if (error) throw error;
  const u = data.user;
  const role = (u.user_metadata?.role as AppRole) ?? fallbackRole();
  return {
    id: u.id,
    email: u.email ?? '',
    phone: u.phone ?? null,
    role,
    isGuest: u.is_anonymous ?? false,
    displayName: (u.user_metadata?.display_name as string) ?? null,
    gender: (u.user_metadata?.gender as Gender) ?? null,
  };
}
