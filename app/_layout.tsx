// Import each weight from its direct submodule, NOT the package index. Each
// index does `export const X = require('./X.ttf')` for EVERY weight, and Metro
// can't tree-shake those CommonJS side-effect requires — so importing from the
// index bundles all 4 Amiri + all 7 IBM Plex weights (~1.5MB of unused fonts).
// Direct submodule paths pull only the weights this app registers below.
import { Amiri_400Regular } from '@expo-google-fonts/amiri/400Regular';
import { Amiri_700Bold } from '@expo-google-fonts/amiri/700Bold';
import { IBMPlexSansArabic_400Regular } from '@expo-google-fonts/ibm-plex-sans-arabic/400Regular';
import { IBMPlexSansArabic_500Medium } from '@expo-google-fonts/ibm-plex-sans-arabic/500Medium';
import { IBMPlexSansArabic_600SemiBold } from '@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold';
import { IBMPlexSansArabic_700Bold } from '@expo-google-fonts/ibm-plex-sans-arabic/700Bold';
import type { Query } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useFonts } from 'expo-font';
import {
  Stack,
  useGlobalSearchParams,
  usePathname,
  useRootNavigationState,
  useRouter,
  useSegments,
  type ErrorBoundaryProps,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  I18nManager,
  LogBox,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import RNRestart from 'react-native-restart';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { onSessionLost, SessionCheckUnreachableError, signOut } from '@/api/auth';
import { isLectureVisibleToViewer } from '@/api/lectures';
import { getResumeTarget } from '@/api/progress';
import { useCurrentUserId } from '@/hooks/useCurrentUserId';
import { usePushTokenRegistration } from '@/hooks/usePushTokenRegistration';
import { forcedSignOutCleanup, useCurrentUser, useEnsureSession } from '@/hooks/useAuth';
import { BrandSplash, SPLASH_INTRO_MS } from '@/components/BrandSplash';
import { Logo } from '@/components/ui/Logo';
import { StartHereCard } from '@/components/onboarding/StartHereCard';
import { TourCard } from '@/components/onboarding/TourCard';
import { StoreUpdatePrompt } from '@/components/StoreUpdatePrompt';
import { AppPopup } from '@/components/AppPopup';
import { appPopupPending } from '@/stores/appPopupStore';
import { useCelebrationStore } from '@/stores/celebrationStore';
import { useTourStore } from '@/stores/tourStore';
import { followLiveForReview, setStoreReviewBlocker } from '@/lib/storeReview';
import { hrefOf, useAutoUpdate, useOpeningUpdate } from '@/lib/autoUpdate';
import { colors, radius } from '@/constants/theme';
import {
  addResponseListener,
  clearBadge,
  configureNotificationHandler,
  getInitialDeepLink,
  NEAR_COMPLETION_PCT,
  RESUME_LONGGAP_HOURS,
} from '@/lib/notifications';
import { pickPhrase } from '@/lib/notificationPhrases';
import { recordAppOpen } from '@/lib/notificationState';
import { isBroadcastPush, runAppOpen } from '@/lib/appOpen';
import { addBubbleListeners, bubbleEligibleNow, maybeShowResumeBubble } from '@/lib/bubble';
import { addForegroundSeconds, shouldShowRatingPrompt } from '@/lib/ratingPrompt';
import { RatingPromptModal } from '@/components/rating/RatingPromptModal';
import { useLiveStore } from '@/stores/liveStore';
import { storeUpdatePromptPending } from '@/stores/storeUpdateStore';
import { GenderPrompt } from '@/components/ui/GenderPrompt';
import { AchievementCelebration } from '@/components/celebration/AchievementCelebration';
import { NOTIF_TEST_MODE } from '@/config';
import { useSettingsStore } from '@/stores/settingsStore';
import { queryClient, reconcileContentListsAfterHydration } from '@/lib/queryClient';
import { BOOT_TIMEOUT_MS, deriveBootReady } from '@/lib/bootReady';
import { initConnectivity, onReconnect } from '@/lib/connectivity';
import { initLiveKit } from '@/lib/liveClient';
import { flushOutbox, startOutbox } from '@/lib/outbox';
import { getMostRecentlyActiveLectureId } from '@/lib/resumeCache';
import { APP_VERSION } from '@/lib/version';
import { queryKeys } from '@/constants/queryKeys';

// Benign dev-only warning: expo-notifications flags 'default' as an unknown
// custom sound even though it's the built-in system sound name.
LogBox.ignoreLogs(["Custom sound 'default' not found in native app."]);

// ── Offline-first query persistence (V10 Feature D) ──────────────────────────
// Persist the query cache to async-storage so a cold OFFLINE launch renders Home
// + sections + lecture lists + notes from disk (no spinner, no network). Only
// stable, non-private content is persisted; volatile/private caches
// (notifications, admin, questions, quiz attempts, buddy, broadcasts, auth,
// signed-URL playback) are never written to disk.
const persister = createAsyncStoragePersister({ storage: AsyncStorage });

/** First key element of the query caches that are safe + useful to persist. */
const PERSISTED_QUERY_ROOTS = new Set<string>([
  'home', // Home data (resume + rails + sections grid)
  'section', // section pages (titles, lecture list, progress, quiz cards)
  'sections', // section flat/edit metadata
  'lecture', // single-lecture playback metadata (title/eyebrow for offline open;
  //            a cached signed URL may be served to the player, but only within a
  //            45-min staleTime (useLecture.ts) that stays under its 3600s TTL)
  'lectures', // recent / featured / by-ids lecture-card lists
  'notes', // private per-lesson notes («حتى الملاحظات»)
  'journey', // journey summary / weekly goal / badges / streak snapshots
  'benefits', // shared lesson benefits (read-only)
  'appContent', // «عن المنصة» + support contact (static)
  'notifications', // the user's own inbox/prefs on the user's own device (V11 · E —
  //                 server stays the source of truth on the next online refetch)
  // LOAD V24: kept across launches so a cold start doesn't refetch them; app_open
  // (src/lib/appOpen.ts) invalidates them when its counts/timestamps say they changed.
  'buddy', // my buddy card state + the last app_open buddy counts (never search results)
  'broadcasts', // Home «التذكيرات النافعة» card
  'schedule', // «الجدول الأسبوعي» (0158) — works offline, refetched when its version moves
]);

function shouldDehydrateQuery(query: Query): boolean {
  if (query.state.status !== 'success') return false; // never persist errors/pending
  const key = query.queryKey;
  if (!Array.isArray(key)) return false;
  if (key.some((part) => part === 'admin')) return false; // defence-in-depth
  // Quizzes (V11 · E): persist ONLY the quiet «اختباراتك» stats line so it renders
  // offline on رحلتي العلمية — never the attempt/intro/result payloads (server-graded,
  // answer-key sensitive, volatile).
  if (key[0] === 'quizzes') return key[1] === 'myStats';
  // Buddy search results are other students' names for one typed query — never persisted.
  if (key[0] === 'buddy' && key[1] === 'search') return false;
  return PERSISTED_QUERY_ROOTS.has(String(key[0]));
}

/**
 * Fired once, right after the persisted query cache finishes restoring from
 * disk — same hook as reconcileContentListsAfterHydration, but also targets
 * the one thing that set deliberately excludes: the single-lecture playback
 * cache entry (`queryKeys.lecture`) for whichever lecture was most recently
 * active per the local resume cache (src/lib/resumeCache.ts). Forces that
 * entry to be treated as invalidated so the very next `playLecture()` call
 * re-fetches a fresh signed URL + server position instead of trusting
 * whatever was serialized to disk right before a possible force-kill (see
 * queryClient.ts's `'lecture'` exclusion comment). `invalidateQueries` here
 * only flags staleness — it doesn't itself force a network call for an
 * inactive (not-yet-mounted) query, so this is safe to run offline too.
 */
function onPersistedCacheHydrated() {
  reconcileContentListsAfterHydration();
  const lastLectureId = getMostRecentlyActiveLectureId();
  if (lastLectureId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.lecture(lastLectureId) });
  }
}

// Arabic-first: force RTL across the whole app — even when the phone's language
// is English (Task 6). `forceRTL` only takes effect after a reload, so on the
// FIRST launch where the layout isn't RTL yet (a fresh install on a non-RTL
// locale) we restart ONCE to apply it. `isRTL` is true on every launch afterwards
// (the pref persists natively), so this never loops. Web can't restart and is LTR
// admin-only, so it's skipped there.
// iOS also enforces this natively in AppDelegate.swift (RCTI18nUtil, before
// the first frame), so the restart below never fires there in a real build;
// it remains as a fallback for a Debug build running an older native binary
// that predates that change. Android has NO equivalent native enforcement in
// MainApplication.kt — it currently relies entirely on the restart below to
// apply forceRTL, which happens to work but isn't guaranteed the way the iOS
// path now is. (TODO: mirror the AppDelegate.swift fix in MainApplication.kt.)
// Expo Go ignores this project's native Android/iOS code (it runs its own
// generic host), so isRTL can still read false there — skip the restart in
// Expo Go since `react-native-restart` has no native module to call in that
// environment (RNRestart is null → throws).
// swapLeftAndRightInRTL(false) keeps left/right styles PHYSICAL in RTL
// (textAlign 'right' means the right edge, absolute right:0 means the right
// edge) — without it RN mirrors them and every text lands on the left.
I18nManager.allowRTL(true);
I18nManager.forceRTL(true);
I18nManager.swapLeftAndRightInRTL(false);

// Web (the admin dashboard) already gets `<html dir="rtl">` from `app/+html.tsx`,
// but that file only applies to the static/export build — the Metro dev server
// serves its own default HTML shell, which defaults to `dir="ltr"`. Set it here
// too, at module scope, so a plain browser element (scrollbar placement, text
// selection, an input missing an explicit `dir`) is never LTR-by-default, in
// dev or in prod.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.documentElement.dir = 'rtl';
  document.documentElement.lang = 'ar';
}

// Connectivity → TanStack onlineManager (V11 · A): paused offlineFirst queries
// resume the instant the network returns, and the offline outbox gets its
// reconnect signal. Module scope, no render coupling.
initConnectivity();
const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
if (Platform.OS !== 'web' && !I18nManager.isRTL && !isExpoGo) {
  RNRestart.restart();
}
// «البث المباشر» (V23): one-time LiveKit registerGlobals, deferred past boot; no-op on web.
initLiveKit();

/**
 * Guest-first boot gate (Task 1). Every install has a session — a silent
 * anonymous one is created on boot when none exists. We hold the app behind a
 * calm loader until that session is ready, so screens mount WITH an
 * authenticated session; otherwise their first data reads race ahead of the anon
 * sign-in and RLS (policies are `to authenticated`) returns empty — Home would
 * flash blank until the next launch. There is NO login-first gate: once ready,
 * Home is the entry point for everyone.
 */
function SessionGate({
  fontsLoaded,
  children,
}: {
  fontsLoaded: boolean;
  children: ReactNode;
}) {
  const { data: user, isLoading } = useCurrentUser();
  const ensure = useEnsureSession();
  const bootedRef = useRef(false);

  // Hard boot timeout (item 9 — offline cold-start hang). On a native cold start
  // that is offline for a long time, or "connected but with no internet data",
  // NEITHER a session nor an error settles: the local session read can stall on an
  // internal auto-refresh, and the anon sign-in network call stays pending forever
  // (the socket opens but no bytes flow — nothing ever errors). Without this the
  // gate below never falls through and the app hangs on the loader. Once this
  // elapses we render from whatever persisted session + persisted query cache
  // exist on disk; the onReconnect retry below still converges once real internet
  // returns. Web never arms it (readiness there is just `!isLoading`).
  const [bootTimedOut, setBootTimedOut] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const timer = setTimeout(() => setBootTimedOut(true), BOOT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Web is the admin dashboard, not the guest student app — never create a
    // silent anonymous session there; admins sign in explicitly (AuthGate routes
    // an unauthenticated web visitor to /sign-in).
    if (Platform.OS === 'web') return;
    if (isLoading || user || bootedRef.current) return;
    bootedRef.current = true;
    ensure.mutate();
  }, [isLoading, user, ensure]);

  // Recovery for the fall-through below: the boot anon sign-in failed (a fresh
  // install opened offline / server unreachable) and the app rendered
  // session-less — every RLS-gated read (`to authenticated`) is returning
  // empty rows, so Home looks blank and STAYS blank even after the network
  // returns (the failed mutation is never retried, and the empty results are
  // cached as successes). Retry the silent sign-in on each offline→online
  // transition; once it lands, refetch everything that was fetched without a
  // session so the app converges without needing a force-restart.
  const ensureFailed = ensure.isError;
  const ensureMutate = ensure.mutate; // stable identity — the effect must not churn per render
  // Armed even while a user is shown: when the device's account could not be
  // checked (SessionCheckUnreachableError) the account stays on screen and this
  // retry finishes the check. ensureSession never mints an anon session over a
  // real one — it returns any session already on the device first (a sign-in
  // or register completed on the (auth) screens wins).
  useEffect(() => {
    if (Platform.OS === 'web' || !ensureFailed) return;
    const retry = () => {
      ensureMutate(undefined, {
        onSuccess: () => void queryClient.invalidateQueries(),
      });
    };
    const offReconnect = onReconnect(retry);
    // Also on every return to the foreground: a phone whose data was slow at
    // boot (never reported "offline") had no offline→online transition to
    // retry on, so it stayed session-less — every request rejected — until a
    // force-restart.
    const appStateSub = AppState.addEventListener('change', (s) => {
      if (s === 'active') retry();
    });
    return () => {
      offReconnect();
      appStateSub.remove();
    };
  }, [ensureFailed, ensureMutate]);

  // Mid-session loss: supabase-js dropped the session on its own (a failed
  // token refresh) while the cached user still says "signed in" — see
  // onSessionLost. Recover exactly like boot does; if that can't complete now
  // (offline), clear the stale user so the retry effect above takes over.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    return onSessionLost(() => {
      ensureMutate(undefined, {
        onSuccess: () => void queryClient.invalidateQueries(),
        // Unreachable server: keep showing the account (it was not rejected);
        // the retry effect above finishes the check once the network is back.
        onError: (e) => {
          if (!(e instanceof SessionCheckUnreachableError)) {
            queryClient.setQueryData(queryKeys.currentUser, null);
          }
        },
      });
    });
  }, [ensureMutate]);

  // Ready once we have a session; if the anon sign-in fails (e.g. offline on a
  // brand-new install) fall through anyway so the app is never stuck on a loader.
  // On web there's no silent session, so readiness is just "auth check finished".
  // The bootTimedOut ceiling covers the connected-but-no-internet case where a
  // session read and the anon sign-in can BOTH stall without ever erroring (item
  // 9). Combined with fontsLoaded (not gated separately beforehand) so the anon
  // sign-in network round-trip and the font load happen in PARALLEL — total
  // boot time is max(fonts, session), not fonts-then-session (P5 perf plan).
  // The opening is drawn whole before the app goes on (phones only: the web is the staff dashboard).
  const [introDone, setIntroDone] = useState(Platform.OS === 'web');
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), SPLASH_INTRO_MS);
    return () => clearTimeout(t);
  }, []);
  const sessionReady = deriveBootReady({
    isWeb: Platform.OS === 'web',
    isLoading,
    hasUser: !!user,
    ensureErrored: ensure.isError,
    timedOut: bootTimedOut,
  });
  const ready = fontsLoaded && sessionReady && introDone;
  // An update of ours is taken now, before he is on any screen (src/lib/autoUpdate.ts).
  const updating = useOpeningUpdate(ready);
  if (!ready || updating) return <BrandSplash named={fontsLoaded} note={updating === 'updating' ? 'جارٍ تحديث التطبيق…' : undefined} />;
  return <>{children}</>;
}

/**
 * Role routing. By the time this renders a session always exists (SessionGate).
 * Steers admins into /admin and keeps non-admins out of it; the (auth) screens
 * stay reachable so a guest can register and a returning user can sign in. The
 * modal player / attachment routes are left alone.
 */
function AuthGate() {
  const { data: user } = useCurrentUser();
  const segments = useSegments();
  const router = useRouter();
  const navState = useRootNavigationState();

  useEffect(() => {
    // Wait until the root navigator is mounted before redirecting, otherwise
    // expo-router warns about updating navigation state too early.
    if (!navState?.key) return;
    const inAdmin = segments[0] === 'admin';
    const inAuth = segments[0] === '(auth)';
    const inSheikh = segments[0] === 'sheikh';
    // «الحلقة» (V23) is shared by every role — a sheikh/staff opening a live room
    // must not be steered back to /sheikh or /admin.
    // (cast: typed routes learn app/live only after the next `expo start`)
    const inLive = (segments[0] as string) === 'live';

    // A publisher (ناشر) is content staff — routed into the admin panel like an
    // admin, but their landing is /admin/lectures (no dashboard) and the shell
    // hides admin-only sections. A sheikh (شيخ) lives in /sheikh (the questions
    // inbox) — never in /admin and never in the student tabs.
    const isStaff = user?.role === 'admin' || user?.role === 'publisher';
    const isSheikh = user?.role === 'sheikh';
    const staffHome = user?.role === 'publisher' ? '/admin/lectures' : '/admin';

    // Web is the admin dashboard (CLAUDE.md): require a real (non-guest) staff
    // session, otherwise steer to sign-in. There is no silent guest on web.
    // A real sheikh login may reach /sheikh on web too.
    if (Platform.OS === 'web') {
      if (isSheikh && !user!.isGuest) {
        // A sheikh lives in /sheikh (their inbox) AND the shared staff screens
        // under /admin (dashboard · quizzes · contributions · analytics) — allow
        // both; only steer them there from elsewhere. Their landing is /sheikh.
        if (!inSheikh && !inAdmin) router.replace('/sheikh' as Parameters<typeof router.replace>[0]);
      } else if (isStaff && !user!.isGuest) {
        if (!inAdmin) router.replace(staffHome);
      } else if (!inAuth) {
        router.replace('/sign-in');
      }
      return;
    }

    // Native: guest-first student app. Steer staff into /admin, sheikhs into
    // /sheikh, others out of both; the (auth) screens stay reachable so a guest
    // can register / sign in. A sheikh may also open the /admin staff screens.
    if (!user) return;
    // No route resolved yet (cold start): a deep link / notification is still
    // being applied. Redirecting now queues a replace() that would land AFTER
    // it and swap e.g. a sheikh's live room out for /sheikh (found on device).
    if ((segments as string[]).length === 0) return;
    if (inLive) return;
    if (isSheikh) {
      if (!inSheikh && !inAdmin) router.replace('/sheikh' as Parameters<typeof router.replace>[0]);
    } else if (isStaff) {
      if (!inAdmin) router.replace(staffHome);
    } else if (inAdmin || inSheikh) {
      router.replace('/');
    }
  }, [user, segments, router, navState?.key]);

  return null;
}

/** Starts a downloaded over-the-air update by itself, when it interrupts nothing (src/lib/autoUpdate.ts). */
function AutoUpdate() {
  const path = usePathname();
  const params = useGlobalSearchParams<Record<string, string>>();
  const router = useRouter();
  useAutoUpdate(
    path,
    hrefOf(path, params),
    () => storeUpdatePromptPending() || appPopupPending() || useTourStore.getState().isActive || useTourStore.getState().startHereVisible || !!useCelebrationStore.getState().current,
    (href) => router.push(href as Parameters<typeof router.push>[0]),
  );
  return null;
}

/**
 * Notifications bootstrap (Phase 2 · feature B): set the foreground handler,
 * resolve permission + the Expo push token (registering it once), and deep-link
 * notification taps via Expo Router. Everything here no-ops on web / simulator /
 * mock so emulator testing never blocks. Renders nothing.
 */
function NotificationsBootstrap() {
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const [ratingPromptVisible, setRatingPromptVisible] = useState(false);
  // The official store review window (src/lib/storeReview.ts) never opens over
  // another window, nor in a session that already showed the internal rating sheet.
  const ratingShownRef = useRef(false);
  if (ratingPromptVisible) ratingShownRef.current = true;
  useEffect(() => {
    setStoreReviewBlocker(
      () =>
        ratingShownRef.current ||
        !!useLiveStore.getState().session ||
        storeUpdatePromptPending() ||
        appPopupPending() ||
        useTourStore.getState().isActive ||
        useTourStore.getState().startHereVisible ||
        !!useCelebrationStore.getState().current,
    );
    return useLiveStore.subscribe((s) =>
      followLiveForReview({ inSession: s.session !== null, connected: s.conn === 'ok' || s.conn === 'poor' }),
    );
  }, []);
  // iOS deferred-gender flow: a women's-section lecture opened (via a
  // notification/deep link) by a user whose gender isn't set yet. Instead of
  // the "قسم النساء" denial, we prompt for gender here; after it's saved we
  // re-check visibility and open the player if the viewer turned out female.
  const [pendingWomenLecture, setPendingWomenLecture] = useState<{
    lectureId: string;
    t: string;
  } | null>(null);
  // Read the freshest gender from inside the deep-link listener without adding
  // `user` to its deps (which would re-subscribe the listener on every user
  // change and could drop a tap mid-flight).
  const genderRef = useRef(user?.gender ?? null);
  genderRef.current = user?.gender ?? null;

  // Foreground presentation handler — set once, independent of auth.
  useEffect(() => {
    configureNotificationHandler();
  }, []);

  usePushTokenRegistration(useCurrentUserId());

  // Deep-link notification taps (lecture → player, section → section page).
  // Handles BOTH a warm tap (listener) and the cold-start tap that launched the
  // app from a killed state (getInitialDeepLink, consumed once on mount).
  useEffect(() => {
    const deepLink = (data: {
      lectureId?: string;
      sectionId?: string;
      positionSec?: number;
      route?: string;
    }) => {
      // A personal notification tap is a fresh chance to reconcile state the push
      // was about — most importantly buddy invites/accepts (route '/'), whose
      // card otherwise stays stale (refetchOnWindowFocus is off). refetchType
      // 'all' so even a not-yet-mounted buddy query refetches now, rather than
      // serving cache when the Home card mounts after navigation.
      // LOAD V24: broadcast pushes (a new lesson / file, a live start) are
      // push-only since 0151 — no inbox row, no buddy change — and are tapped on
      // thousands of phones within minutes, so they refetch nothing here.
      if (!isBroadcastPush(data)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
        if (data.route === '/' || (data.route ?? '').includes('buddy')) {
          void queryClient.invalidateQueries({
            queryKey: ['buddy'],
            refetchType: 'all',
            predicate: (q) => q.queryKey[1] !== 'search' && q.queryKey[1] !== 'openCounts',
          });
        }
        // 0166 «تم تصحيح اختبارك»: the cached result / quiz cards still say
        // «بانتظار التصحيح» — refetch them so the tap lands on the final result.
        if ((data.route ?? '').startsWith('/certificate/')) {
          void queryClient.invalidateQueries({ queryKey: ['certificates'] });
        }
        if ((data.route ?? '').startsWith('/quiz-result/')) {
          void queryClient.invalidateQueries({ queryKey: ['quizzes'] });
          void queryClient.invalidateQueries({ queryKey: ['section'] });
        }
      }
      if (data.lectureId) {
        // Carry the paused second so the player opens at the exact position (§8).
        const t =
          typeof data.positionSec === 'number' && data.positionSec > 0
            ? `?t=${Math.round(data.positionSec)}`
            : '';
        const lectureId = data.lectureId;
        // Notification-open gender guard (0072): the push broadcasts to
        // everyone, so this single check runs only here, right before
        // opening from a notification — never on normal browsing.
        void isLectureVisibleToViewer(lectureId).then((visible) => {
          if (visible) {
            router.push(`/player/${lectureId}${t}`);
          } else if (Platform.OS === 'ios' && !genderRef.current) {
            // iOS + gender never set: this is the "first attempt to access the
            // women's section" case — prompt for gender instead of denying, then
            // re-check (female ⇒ open, male ⇒ the usual denial fires on re-check).
            setPendingWomenLecture({ lectureId, t });
          } else {
            Alert.alert('هذا الدرس ضمن قسم النساء', 'هذا المحتوى مخصص لقسم النساء.');
          }
        });
      } else if (data.sectionId) {
        router.push(`/(student)/section/${data.sectionId}`);
      } else if (data.route) {
        // e.g. weekly-goal nudge → رحلتي العلمية.
        router.push(data.route as Parameters<typeof router.push>[0]);
      }
    };
    let handled = false;
    void getInitialDeepLink().then((data) => {
      if (data && !handled) {
        handled = true;
        deepLink(data);
      }
    });
    return addResponseListener((data) => {
      handled = true;
      deepLink(data);
    });
  }, [router]);

  // App-open hook: record the open (resets the daily dead-man's-switch) and
  // re-arm/cancel the daily reminder per its pref on every foreground. Runs once
  // on mount (cold start counts as an open) and on each AppState → active.
  useEffect(() => {
    if (!user) return;
    // Offline outbox (V11 · B): wire reconnect + post-boot triggers once the
    // session is ready, then drain on every foreground below.
    startOutbox();
    // LOAD V24: everything the server knows about this open — last-opened stamp,
    // ban/deleted check, inbox + buddy change detection, the daily-reminder
    // inputs (§7: the remembrance defers to an in-progress lesson), the live
    // card and the version gate — comes from ONE app_open RPC, at most every
    // 15 min (forced on the cold start). It refetches only what changed; before
    // V24 each foreground fired 8–12 requests (incl. a GoTrue /user call).
    // A ban/deletion drops the session exactly like before: forcedSignOutCleanup
    // mirrors a manual sign-out's device cleanup (audio, reminders, the banned
    // account's outbox, the query cache) and its currentUser write makes
    // AuthGate reroute immediately.
    const onSignedOut = async () => {
      const restored = await signOut().catch(() => null);
      await forcedSignOutCleanup(restored);
    };
    const onActive = (force: boolean) => {
      void recordAppOpen();
      void clearBadge(); // reset the launcher "new lessons" count on open (Issue 8)
      void flushOutbox(); // replay any queued offline activity/note/goal writes (local queue)
      void runAppOpen({ force, onSignedOut });
    };
    onActive(true);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') onActive(false);
    });
    return () => sub.remove();
  }, [user]);

  // Star-rating prompt: track cumulative foreground time (not one continuous
  // session — summed across app opens) and offer the prompt once the running
  // total crosses the next threshold (src/lib/ratingPrompt.ts). Native only —
  // web is the admin dashboard, not the student app.
  useEffect(() => {
    if (!user || Platform.OS === 'web') return;
    let sessionStart = Date.now();
    const flushElapsed = () => {
      const elapsedSec = (Date.now() - sessionStart) / 1000;
      void addForegroundSeconds(elapsedSec);
    };
    const maybePrompt = () => {
      // Never over a live majlis (it popped up over the halaqa on the device,
      // 2026-09-30); the next return to the app asks again.
      const busy = () => !!useLiveStore.getState().session || storeUpdatePromptPending() || appPopupPending();
      if (busy()) return;
      void shouldShowRatingPrompt().then((show) => {
        if (show && !busy()) setRatingPromptVisible(true);
      });
    };
    maybePrompt();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        sessionStart = Date.now();
        maybePrompt();
      } else if (state === 'background') {
        flushElapsed();
      }
    });
    return () => {
      flushElapsed();
      sub.remove();
    };
  }, [user]);

  // Floating bubble (Phase 9, experimental, flag-gated): on the native unlock
  // trigger, surface a resume bubble over other apps if eligible; a tap opens
  // the player at the paused second. No-ops entirely until the native module is
  // linked + consent given (bubbleEligibleNow gates everything).
  useEffect(() => {
    if (!user) return;
    const tryShow = () => {
      void (async () => {
        const consentOn =
          useSettingsStore.getState().bubbleConsent || NOTIF_TEST_MODE;
        if (!(await bubbleEligibleNow(consentOn))) return;
        const target = await getResumeTarget();
        if (!target) return;
        // Show a calm resume PHRASE (not the lesson title), picked by the same
        // variant logic as the reminder ladder: long-gap (>3 days idle) wins,
        // else near-completion (>70% listened) vs general. Reuses the shared
        // phrase banks so wording has one home.
        const daysIdle =
          (Date.now() - new Date(target.updatedAt).getTime()) / (24 * 60 * 60 * 1000);
        const fraction =
          target.durationSec > 0 ? target.positionSec / target.durationSec : 0;
        const variant =
          daysIdle > RESUME_LONGGAP_HOURS / 24
            ? 'resume_longgap'
            : fraction > NEAR_COMPLETION_PCT
              ? 'resume_near'
              : 'resume_general';
        await maybeShowResumeBubble({
          consentOn,
          lessonId: target.lectureId,
          positionSec: target.positionSec,
          text: await pickPhrase(variant),
        });
      })();
    };
    const removeNative = addBubbleListeners({
      onUserPresent: tryShow,
      onBubbleTap: (data) => {
        if (!data.lessonId) return;
        const t =
          typeof data.positionSec === 'number' && data.positionSec > 0
            ? `?t=${Math.round(data.positionSec)}`
            : '';
        router.push(`/player/${data.lessonId}${t}`);
      },
    });
    // Usage moments: the unlock (onUserPresent) AND app→background (the student
    // left the app to use the phone) both try to surface the bubble. The latter
    // is the reliable trigger (ACTION_USER_PRESENT needs a keyguard); the ≤3/day
    // cap + ≥2h gap keep it calm. eligibility no-ops everything when off.
    const bgSub = AppState.addEventListener('change', (s) => {
      if (s === 'background') tryShow();
    });
    return () => {
      removeNative();
      bgSub.remove();
    };
  }, [user, router]);

  return (
    <>
      <RatingPromptModal
        visible={ratingPromptVisible}
        onClose={() => setRatingPromptVisible(false)}
      />
      {/* iOS deferred-gender: prompt when a women's-section lecture was opened
          before gender was set. After saving, re-check server visibility —
          female ⇒ open the player, male ⇒ the standard "قسم النساء" denial. */}
      <GenderPrompt
        visible={!!pendingWomenLecture}
        message="هذا المحتوى ضمن قسم النساء. يرجى تحديد الجنس للمتابعة."
        onClose={() => setPendingWomenLecture(null)}
        onResolved={() => {
          const pending = pendingWomenLecture;
          setPendingWomenLecture(null);
          if (!pending) return;
          void isLectureVisibleToViewer(pending.lectureId).then((visible) => {
            if (visible) {
              router.push(`/player/${pending.lectureId}${pending.t}`);
            } else {
              Alert.alert('هذا الدرس ضمن قسم النساء', 'هذا المحتوى مخصص لقسم النساء.');
            }
          });
        }}
      />
    </>
  );
}

/**
 * Root crash screen (expo-router's route-level ErrorBoundary export). Catches
 * any unhandled render/lifecycle throw anywhere in the route tree — without
 * this, a release build hard-crashes to the launcher on native and blanks the
 * page on web, with no way back in. The Try wrapper replaces the ENTIRE root
 * layout when it trips, so this must stay self-contained: plain views + theme
 * constants only — no query client, no safe-area provider, no router, no
 * custom fonts (the crash may pre-date the font load).
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.bgSand,
        padding: 32,
        gap: 20,
      }}
    >
      <Logo size={84} />
      <Text
        style={{
          color: colors.primaryTeal,
          fontSize: 20,
          fontWeight: '700',
          textAlign: 'center',
          writingDirection: 'rtl',
        }}
      >
        حدث خللٌ غير متوقع
      </Text>
      <Text
        style={{
          color: colors.textMuted,
          fontSize: 14,
          lineHeight: 24,
          textAlign: 'center',
          writingDirection: 'rtl',
        }}
      >
        نعتذر عن هذا العارض، جرّب المحاولة مرة أخرى.
      </Text>
      {__DEV__ ? (
        <Text allowFontScaling={false} style={{ color: colors.textGhost, fontSize: 11, textAlign: 'center' }}>
          {error.message}
        </Text>
      ) : null}
      <Pressable
        onPress={() => void retry()}
        accessibilityRole="button"
        style={({ pressed }) => ({
          backgroundColor: colors.primaryTeal,
          paddingHorizontal: 28,
          paddingVertical: 14,
          borderRadius: radius.input,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text allowFontScaling={false} style={{ color: colors.onTealPrimary, fontSize: 15, fontWeight: '600' }}>
          إعادة المحاولة
        </Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  // Not an early return before the provider tree (P5 perf plan): mounting
  // QueryClientProvider unconditionally lets SessionGate's anon sign-in kick
  // off immediately, in parallel with the font load, instead of waiting for
  // fonts to resolve first.
  // `fontError` counts as "loaded": a failed font fetch (a flaky network
  // loading the web dashboard is the realistic case — native assets are
  // bundled) must fall back to system fonts, not hold the whole app on the
  // boot loader forever.
  const [fontsLoaded, fontError] = useFonts({
    Amiri_400Regular,
    Amiri_700Bold,
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: 30 * 24 * 3600_000,
        buster: APP_VERSION,
        dehydrateOptions: { shouldDehydrateQuery },
      }}
      // Phase 3.4 fix: once the persisted cache has been restored from disk (and
      // already rendered), reconcile the "admin can add/remove/unpublish"
      // content-list roots (home/section/sections/lectures) against the server in
      // the background — see reconcileContentListsAfterHydration for why this is
      // scoped instead of a blanket refetch-everything-on-launch. Also forces a
      // targeted invalidation of the last-active lecture's playback cache entry
      // — see onPersistedCacheHydrated above.
      onSuccess={onPersistedCacheHydrated}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          {/* SDK 56's expo-status-bar has no backgroundColor prop (Android 15
              edge-to-edge is always on) — the status-bar fog is Screen.tsx's job. */}
          <StatusBar style="dark" />
          <SessionGate fontsLoaded={fontsLoaded || !!fontError}>
            <>
              <AuthGate />
              <NotificationsBootstrap />
              {Platform.OS !== 'web' && <AutoUpdate />}
              <TourCard />
              <StartHereCard />
              <StoreUpdatePrompt />
              <AppPopup />
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: colors.bgSand },
                }}
              >
                {/* Full-screen player presented modally over the student app. iOS's
                    native `modal` presentation already peeks the screen beneath and
                    supports swipe-down-to-dismiss out of the box. Android's `modal`
                    presentation has neither, so the player screen itself renders the
                    peek gap + swipe gesture on top of a `transparentModal` there.
                    `contentStyle` must be overridden to transparent here — the Stack's
                    own screenOptions.contentStyle (bgSand, above) would otherwise win
                    and paint the WHOLE native screen surface opaque cream even for
                    `transparentModal`, hiding the (student) screen beneath for the
                    entire drag + the native pop transition (the ~200ms blank-screen
                    flash on swipe-down-to-dismiss). iOS's opaque `modal` doesn't need
                    this — UIKit manages the peek/backing natively there. */}
                {/* Android animation is `fade`, not `slide_from_bottom`: the native
                    slide moved the WHOLE transparent surface (dim backdrop included),
                    so the backdrop strip visibly rode up the screen as a floating
                    dark rectangle on every open. The player screen slides its own
                    sheet up/down with Reanimated and derives the backdrop dim from
                    the same value; the short native fade just overlaps it. */}
                <Stack.Screen
                  name="player/[id]"
                  options={{
                    presentation: Platform.OS === 'android' ? 'transparentModal' : 'modal',
                    animation: Platform.OS === 'android' ? 'fade' : undefined,
                    contentStyle:
                      Platform.OS === 'android' ? { backgroundColor: 'transparent' } : undefined,
                  }}
                />
                {/* «الحلقة» (V23 §7.3) — presented exactly like the player: the room
                    renders its own Android peek-sheet (LiveRoomSheet). */}
                <Stack.Screen
                  name="live/[id]"
                  options={{
                    presentation: Platform.OS === 'android' ? 'transparentModal' : 'modal',
                    animation: Platform.OS === 'android' ? 'fade' : undefined,
                    contentStyle:
                      Platform.OS === 'android' ? { backgroundColor: 'transparent' } : undefined,
                  }}
                />
                {/* The host's green room (V23 P4) — same presentation as the room. */}
                <Stack.Screen
                  name="live/green/[id]"
                  options={{
                    presentation: Platform.OS === 'android' ? 'transparentModal' : 'modal',
                    animation: Platform.OS === 'android' ? 'fade' : undefined,
                    contentStyle:
                      Platform.OS === 'android' ? { backgroundColor: 'transparent' } : undefined,
                  }}
                />
              </Stack>
              {/* Unified achievement celebration (V20 · §15). Mounted once above
                  the Stack so it overlays every screen; it self-hides when the
                  celebration queue is empty. */}
              <AchievementCelebration />
            </>
          </SessionGate>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </PersistQueryClientProvider>
  );
}
