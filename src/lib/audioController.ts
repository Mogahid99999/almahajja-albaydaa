/**
 * The single owner of the expo-audio player instance.
 *
 * Everything that plays audio (Home feature card, section rows, mini player,
 * full player) calls these functions; they drive `usePlayerStore` and persist
 * progress. Keeping one player + one writer avoids the "two things playing"
 * class of bugs and keeps play/pause state consistent everywhere (PRD §8).
 */
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import * as Linking from 'expo-linking';

import {
  COMPLETE_THRESHOLD,
  MAX_LISTEN_TICK_SEC,
  PROGRESS_LOCAL_MIRROR_MS,
  PROGRESS_SERVER_SAVE_MS,
} from '@/config';
import { freeAudio } from '@/lib/audioFree';
import { getLecturePlayback, getNextLecture, getPreviousLecture } from '@/api/lectures';
import { getLectureBenefits } from '@/api/benefits';
import { getMyNote } from '@/api/notes';
import { getPublicQuestions } from '@/api/questions';
import { saveLectureProgress } from '@/api/progress';
import { badgeCelebration } from '@/constants/badges';
import { celebrate } from '@/stores/celebrationStore';
import { queryKeys } from '@/constants/queryKeys';
import { askFor, registerAudioOwner, takeAudio } from '@/lib/audioOwner';
import { isOnlineSync, onReconnect, refreshOnline } from '@/lib/connectivity';
import {
  findDownloadedNeighbor,
  localUriFor,
  readDownloadMeta,
  updateDownloadPosition,
} from '@/lib/downloads';
import { queryClient } from '@/lib/queryClient';
import { readResumePosition, saveResumePosition } from '@/lib/resumeCache';
import { followListeningForReview, noteReviewMoment } from '@/lib/storeReview';
import { usePlayerStore, type PlaybackRate } from '@/stores/playerStore';
import { useSettingsStore } from '@/stores/settingsStore';

// Reuse window for a prefetched playback entry (V11 · D). Kept well under the
// signed-URL TTL (3600s) so a cached URL served to the player is always valid; a
// staler (e.g. persisted) entry is past this and gets refetched fresh.
const LECTURE_PLAYBACK_STALE = 30 * 60_000;

// Mint budget for the row-mount warm-up below (audit F-503, closing F-039):
// every prefetch that actually fetches costs a `getLecturePlayback` round-trip
// (an r2-read-url signed-URL mint + an attachments read), and each lecture id is
// its own cache key, so query-cache dedupe alone puts NO bound on a fast scroll
// through a 500-lecture section — that's hundreds of edge-function calls for
// rows nobody will tap. Cap the number of prefetch fetches in flight; rows over
// the cap simply skip warming (tap-time `preloadLecture` still loads them
// normally). Already-fresh entries bypass the budget — they cost nothing.
const MAX_PREFETCH_IN_FLIGHT = 4;
let prefetchInFlight = 0;

/**
 * Warm a lecture's playback metadata (+ signed URL) into the same cache entry the
 * player reads (queryKeys.lecture). Makes auto-advance / the "next" button and the
 * resume card gapless. No-op offline (skipped by the caller) or while still fresh.
 *
 * Exported so lecture ROWS can warm themselves while just sitting on screen (see
 * LectureRowItem) — tap-time preloading alone (`preloadLecture`) still pays the
 * full signed-URL network round-trip for a lecture nobody has looked at yet; this
 * is what makes a tap on an already-warmed row start with no network wait at all.
 * Best-effort: bounded by {@link MAX_PREFETCH_IN_FLIGHT}.
 */
export function prefetchPlayback(lectureId: string) {
  const state = queryClient.getQueryState(queryKeys.lecture(lectureId));
  const fresh =
    state?.status === 'success' &&
    !state.isInvalidated &&
    Date.now() - state.dataUpdatedAt < LECTURE_PLAYBACK_STALE;
  if (fresh) return; // prefetchQuery would no-op anyway — don't spend budget
  if (prefetchInFlight >= MAX_PREFETCH_IN_FLIGHT) return;
  prefetchInFlight++;
  void queryClient
    .prefetchQuery({
      queryKey: queryKeys.lecture(lectureId),
      queryFn: () => getLecturePlayback(lectureId),
      staleTime: LECTURE_PLAYBACK_STALE,
    })
    .finally(() => {
      prefetchInFlight--;
    });
}

/**
 * FORCE-warm a lecture's playback (fresh signed URL) into the cache, bypassing
 * staleTime — used just before a near-end auto-advance handoff so the next
 * lecture is fully ready with a brand-new URL while the current one is still
 * playing (see `WARM_NEXT_LEAD_SEC`). Unlike `prefetchPlayback`, this refetches
 * even a cached entry, so a URL that was minted at the START of a long lecture
 * (and might be near its 60-min TTL by the time the lecture ends) is renewed. The
 * returned promise is awaited by the caller's fire-and-forget path only to log
 * nothing — it never blocks playback.
 */
function warmNextPlayback(lectureId: string): Promise<unknown> {
  return queryClient
    .fetchQuery({
      queryKey: queryKeys.lecture(lectureId),
      queryFn: () => getLecturePlayback(lectureId),
      staleTime: 0,
    })
    .catch(() => {
      /* best-effort — a failed warm just means the handoff falls back to a
         live fetch (which still works when unlocked / not dozing). */
    });
}

/**
 * Prefetch the NEXT lecture's LESSON TOOLS — private note, shared فوائد, and the
 * public أسئلة thread — into the SAME cache entries the tools read (queryKeys.
 * lectureNote / lectureBenefits / publicQuestions), so when auto-advance swaps the
 * playing track in place the «أدوات الدرس» chips + their screens show the new
 * lecture's data instantly with no fetch flash. Fired alongside the near-end
 * warm-ahead (still online, CPU/network alive). Best-effort per query:
 *  - prefetchQuery no-ops on a still-fresh entry, so a re-fire costs nothing;
 *  - guest sessions get null note / empty «mine» questions under RLS — harmless;
 *  - the public-questions key must match usePublicQuestions('lecture', id) EXACTLY
 *    (scope 'lecture', no category) so the board reads THIS warmed entry.
 * OFFLINE this is skipped by the caller — a downloaded next lecture's tools come
 * from whatever the persisted cache already holds (an unopened one shows its calm
 * empty state), never a network call.
 */
function prefetchLessonTools(lectureId: string) {
  void queryClient
    .prefetchQuery({
      queryKey: queryKeys.lectureNote(lectureId),
      queryFn: () => getMyNote(lectureId),
    })
    .catch(() => {});
  void queryClient
    .prefetchQuery({
      queryKey: queryKeys.lectureBenefits(lectureId),
      queryFn: () => getLectureBenefits(lectureId),
    })
    .catch(() => {});
  void queryClient
    .prefetchQuery({
      queryKey: queryKeys.publicQuestions('lecture', lectureId),
      queryFn: () => getPublicQuestions('lecture', lectureId),
    })
    .catch(() => {});
}

let player: AudioPlayer | null = null;
let currentId: string | null = null;
let currentDuration = 0;
let currentSectionId: string | null = null;
let currentOrder = 0;
let lastSavedAt = 0;
/** Last LOCAL resume mirror (no network) — see PROGRESS_LOCAL_MIRROR_MS. */
let lastMirroredAt = 0;
// V11 · C: the forward listened delta is computed here (no prev SELECT) — track
// the last position we credited, whether we've saved this track yet (firstTouch),
// and whether we've already reported this track's completion (so a re-listen or a
// second tick past 90% doesn't re-fire completion badges/praise). Reset on load.
let lastSavedPos = 0;
let hasSavedTrack = false;
let trackCompleted = false;
let audioModeSet = false;
// A programmatic seek can make the player emit `didJustFinish` (e.g. it clamps a
// past-the-end target to the end). Finishes within this window are ignored so a
// seek never trips completion / auto-advance (Issue 7).
let seekGuardUntil = 0;
// True once the current track has reached its natural end. A player in that
// native ENDED state cannot be reliably revived with `replace()` + `play()`
// (same class of bug that made stop() fully release the instance), so the next
// load recreates the player from scratch instead of reusing it. Cleared when a
// fresh player starts. This is the fix for "auto-advance leaves the next lecture
// silent until you fully close and reopen the player".
let justFinished = false;
// The lecture id we have already auto-advanced FROM, so a repeated
// `didJustFinish` for the same ended track can never fire auto-advance twice.
// Naturally resets when the next track becomes current (its id differs).
let lastAutoAdvancedFrom: string | null = null;
// The next-lecture id we've already warmed for a near-end handoff, so the
// warm-ahead refresh (below) fires at most once per track. Reset on load.
let warmedNextFor: string | null = null;
// How many seconds before the current track ends we (re)warm the NEXT lecture's
// full playback data + fresh signed URL. This is the fix for "auto-advance to a
// NEW lecture fails intermittently when the screen is locked": the handoff at
// `didJustFinish` must need ZERO network (Android Doze throttles the app's
// network the moment the screen locks), so the next lecture is prepared while
// the current one is still audibly playing (CPU kept alive by the media
// foreground service). Chosen comfortably under the 60-min signed-URL TTL and
// long enough to absorb a slow round-trip on a weak signal.
const WARM_NEXT_LEAD_SEC = 120;
// Monotonic load token. Each `loadLecture` bumps it and captures its own value;
// after any await, a load whose token is no longer current bails before mutating
// shared player state. This makes rapid track switching deterministic — tap A
// then quickly tap B (or an auto-advance racing a manual tap) — the LAST
// requested lecture always wins, and a slow-resolving earlier load can never
// clobber it or flash its track onto the screen.
let loadGen = 0;

/** Options accepted by the load path. `restart` forces playback from 0:00.
 * `_isErrorRetry` is internal-only (see `onStatus`'s error handling below) — it
 * marks a load as a silent auto-retry so it doesn't reset `errorRetryCount`. */
type LoadOpts = { startAtSec?: number; restart?: boolean; _isErrorRetry?: boolean; /** The downloaded file does not open: from the internet this time. */ _stream?: boolean };

// A streamed track's `status.error` is often a transient hiccup (weak/flapping
// signal) rather than a real failure — expo-audio has no built-in retry, so left
// alone every hiccup immediately surfaced the hard "تعذّر تشغيل" notice. Give it a
// couple of silent rebuild attempts first; only the last one — the track that
// really can't play — reaches the user. Reset whenever a genuinely new load
// starts (loadLectureBody, below), so this can't itself become an infinite loop.
const MAX_ERROR_RETRIES = 2;
const ERROR_RETRY_DELAY_MS = 1500;
let errorRetryCount = 0;

// Force the next startPlayer to recreate the native player from scratch rather
// than `replace()`. Set by connectivity recovery: a stream that stalled or
// errored while the network was gone may be in a native state a bare replace()
// can't revive, so we rebuild it — same reasoning as the `justFinished` path.
let forceFreshPlayer = false;

// We INTEND the current track to be playing (startPlayer called play()). For a
// freshly-CREATED streaming player (the auto-advance-to-a-new-lecture case), the
// early play() can be a no-op because the native source isn't decoded/ready yet
// — the track then loads but sits PAUSED until the user taps play (reported:
// "auto-advance switches the lecture but doesn't start it, only online, only for
// never-played lectures"). This flag lets onStatus re-issue play() once the
// source becomes loaded. Cleared by a deliberate pause/toggle so it never fights
// the user. `autoPlayRetries` bounds the re-issue so a genuinely unplayable
// source can't loop.
let intendPlay = false;
let autoPlayRetries = 0;
const MAX_AUTOPLAY_RETRIES = 5;
// Set true the first time the CURRENT track actually reports playing. The
// auto-start guard only fires BEFORE this (i.e. the track never got going) — so
// once a track has really started, a later pause from the lock-screen /
// notification (which doesn't route through toggle()/pause()) is fully honored
// and never overridden. Reset per load in resetTrackProgress.
let hasStartedPlaying = false;

// Hard ceiling on the signed-URL resolution before we stop waiting (weak/flaky
// signal). Without it, `ensureQueryData` (networkMode 'offlineFirst', no wired
// timeout) can hang far past what reads as "the player is stuck" to the user.
// On timeout the load rejects → the player screen shows its calm offline/retry
// notice instead of an endless spinner.
const PLAYBACK_FETCH_TIMEOUT_MS = 15_000;

/** Reject `p` if it hasn't settled within `ms` (used to bound the URL fetch). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('playback fetch timed out')), ms);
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
// The lecture currently being loaded by `loadLecture` (set synchronously before
// any await, cleared when it settles). Lets `preloadLecture` no-op a redundant
// call for the SAME lecture that's already in flight — e.g. a row's onPress
// starts the load, then the player screen mounts a beat later and would
// otherwise kick off a second, wasted load (Issue: tap→play delay fix below).
let pendingId: string | null = null;
// The in-flight load's promise (audit F-500). `preloadLecture` hands THIS back
// for a redundant same-lecture call instead of a fresh resolved promise — so
// when the row's tap started the load and the player screen's mount effect is
// the second caller, the screen's `.catch(→ unavailable)` is attached to the
// REAL load. Without it, a load that failed after the screen mounted (offline
// race, or the 15s URL-fetch timeout) was silently dropped: the row's `void`ed
// promise carried the rejection nowhere and the screen sat dead with no notice.
let pendingPromise: Promise<void> | null = null;

const store = () => usePlayerStore.getState();

async function ensureAudioMode() {
  if (audioModeSet) return;
  audioModeSet = true;
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      // Required for the system lock-screen / shade media controls to bind to our
      // player (expo-audio only associates them under exclusive focus). It also
      // means starting a lecture pauses other apps' audio — right for a lesson.
      interruptionMode: 'doNotMix',
    });
  } catch {
    // Non-fatal (e.g. web) — playback still works.
  }
}

/** Which transport buttons the system media controls should show. */
const LOCK_SCREEN_OPTIONS = { showSeekForward: true, showSeekBackward: true } as const;

/**
 * Lock-screen metadata. Superset of expo-audio's `AudioMetadata` — `durationMs`
 * and `deepLinkUri` are consumed by our expo-audio patch (see patches/): the
 * former populates the scrubber (streaming duration isn't on the MediaItem, so
 * the bar is empty without it), the latter makes a notification tap open the
 * full player instead of just the launcher.
 */
type LockScreenMetadata = {
  title?: string;
  artist?: string;
  albumTitle?: string;
  artworkUrl?: string;
  durationMs?: number;
  deepLinkUri?: string;
};

/**
 * Publish the current track to the OS media controls (lock screen + notification
 * shade), backed by expo-audio's built-in MediaSession + foreground service. This
 * keeps audio alive when backgrounded/closed and surfaces prev / play-pause / next
 * + a live position scrubber, the title/sheikh — all driven by the SAME player, so
 * the system controls and the in-app mini/full player stay in sync.
 *
 * Idempotent: calling it again for the same player just refreshes the metadata
 * (e.g. after auto-advancing to the next lecture). Guarded so web (no lock-screen
 * API) and any native hiccup stay non-fatal.
 */
function syncLockScreen() {
  if (!player) return;
  const s = store();
  const id = currentId;
  const metadata: LockScreenMetadata = {
    title: s.title ?? '',
    artist: s.sheikhName ?? undefined,
    durationMs: s.durationSec > 0 ? Math.round(s.durationSec * 1000) : undefined,
    deepLinkUri: id ? Linking.createURL(`/player/${id}`) : undefined,
  };
  try {
    player.setActiveForLockScreen(true, metadata, LOCK_SCREEN_OPTIONS);
  } catch {
    // Non-fatal (e.g. web, or lock-screen controls unavailable).
  }
}

function onStatus(status: AudioStatus) {
  const s = store();
  // Duration truth (Issue 7): for a STREAMING source `status.duration` is often
  // 0/absent, so also fall back to the player's own known duration. Whichever is
  // a real (>0) value is the single source of truth — the DB `duration_sec` is
  // only a seed and is frequently inaccurate, which would otherwise make the
  // waveform map a tap to the wrong absolute second (and over-seek past the end).
  const reported =
    status.duration && status.duration > 0
      ? status.duration
      : player?.duration && player.duration > 0
        ? player.duration
        : 0;
  if (reported > 0 && reported !== currentDuration) {
    const wasSeed = currentDuration <= 0 || Math.abs(reported - currentDuration) > 1;
    currentDuration = reported;
    s.setDuration(reported);
    // Refresh the lock-screen scrubber max the first time the real length lands.
    if (wasSeed) syncLockScreen();
  }
  // Hard clamp (Plan 5 · item 8): some sources report `currentTime` running
  // 30-40s past the known duration for a few ticks right before playback
  // actually stops — never let the UI (or a persisted position) show a value
  // past the track's own length.
  const rawPosition = status.currentTime ?? 0;
  const clampedPosition = currentDuration > 0 ? Math.min(rawPosition, currentDuration) : rawPosition;
  s.setPosition(clampedPosition);
  s.setPlaying(status.playing);
  if (status.isLoaded) s.setLoading(false);

  // Auto-start guard (auto-advance to a NEW streaming lecture): startPlayer
  // called play() but a just-created native source can ignore it until it's
  // decoded, so the switched-to track loads but sits PAUSED until a manual tap.
  // If we still INTEND to play, the source is now loaded, it hasn't started yet
  // (`!hasStartedPlaying`), and it isn't playing/errored/ended — re-issue play()
  // so it starts on its own. The `!hasStartedPlaying` gate means this ONLY ever
  // nudges a track that never got going; once a track has really started, a
  // later pause from the lock-screen/notification is honored and never
  // overridden. Bounded so a genuinely unplayable source can't loop.
  if (status.playing) {
    hasStartedPlaying = true;
    autoPlayRetries = 0;
  } else if (
    intendPlay &&
    !hasStartedPlaying &&
    status.isLoaded &&
    !status.didJustFinish &&
    !status.error &&
    currentId &&
    autoPlayRetries < MAX_AUTOPLAY_RETRIES
  ) {
    autoPlayRetries++;
    try {
      player?.play();
    } catch {
      /* next status tick retries */
    }
  }

  // Mid-playback re-buffering (weak/lost signal): the track is already loaded and
  // has played into the timeline (position > 0) but has run dry waiting for more
  // data. Surface it as a calm "reconnecting" hint (distinct from the initial-open
  // spinner, which the position>0 gate keeps this off) so it never looks like a
  // frozen player. Clears the instant audio flows again. A user pause reports
  // isBuffering:false, so this won't false-positive on a deliberate pause.
  const stalled =
    !!status.isBuffering && status.isLoaded && clampedPosition > 0 && !status.didJustFinish;
  if (stalled !== s.isStalled) s.setStalled(stalled);

  // ── Warm-ahead for a gapless, LOCK-SCREEN-SAFE auto-advance ──────────────────
  // As the current track nears its end (and auto-advance is on with a known next
  // lecture), force-warm the NEXT lecture's full playback + a FRESH signed URL
  // into the cache NOW — while we're still playing and the CPU/network are alive.
  // This is what makes auto-advance to a brand-new (never-played, not-downloaded)
  // lecture work reliably once the screen is locked: at `didJustFinish` the
  // handoff then reads a ready cache entry and needs NO network, so Android Doze
  // throttling the app's connectivity the instant the screen locked can't stall
  // it. Fires at most once per track (`warmedNextFor`). Skipped offline (nothing
  // to warm — a downloaded next lecture already plays from its local file).
  if (
    status.playing &&
    currentDuration > 0 &&
    clampedPosition >= currentDuration - WARM_NEXT_LEAD_SEC &&
    useSettingsStore.getState().autoAdvance &&
    isOnlineSync()
  ) {
    const nextId = s.nextLectureId;
    if (nextId && warmedNextFor !== nextId && localUriFor(nextId) == null) {
      warmedNextFor = nextId;
      void warmNextPlayback(nextId);
      // Prepare the next lecture's lesson tools too (note · فوائد · أسئلة) so the
      // in-place auto-advance swaps them instantly instead of flashing a fetch or
      // showing the previous lecture until a manual refresh.
      prefetchLessonTools(nextId);
    }
  }

  // Phase 3.5 — expo-audio surfaces a load/playback failure (e.g. logcat's
  // `PlaybackState state=ERROR(7) error="Source error"`) via `status.error`, which
  // was previously read nowhere: `isLoading` only clears `if (status.isLoaded)`,
  // so an error that never reaches `isLoaded: true` left the spinner stuck
  // indefinitely. Surface it in the store so the player screen can show a calm
  // retry state instead. Cleared the moment a status without an error arrives
  // (a fresh load, or the SDK's own recovery) so a resolved failure doesn't keep
  // showing the retry UI.
  if (status.error) {
    const id = currentId;
    if (id && errorRetryCount < MAX_ERROR_RETRIES) {
      // Silent retry: rebuild the player from where it failed, no error shown yet.
      errorRetryCount++;
      const at = player?.currentTime ?? s.positionSec;
      forceFreshPlayer = true;
      s.setLoading(true);
      setTimeout(() => {
        if (currentId !== id) return; // superseded by a newer load — drop it
        // A downloaded file that does not open twice is played from the internet, if there is any.
        const stream = errorRetryCount >= MAX_ERROR_RETRIES && localUriFor(id) != null && isOnlineSync();
        reloadCurrent(id, { startAtSec: at, _isErrorRetry: true, ...(stream ? { _stream: true } : null) });
      }, ERROR_RETRY_DELAY_MS);
    } else {
      s.setLoading(false);
      s.setPlaying(false);
      s.setLoadError(status.error);
    }
  } else if (s.loadError) {
    s.setLoadError(null);
  }

  // While playing: the server save every PROGRESS_SERVER_SAVE_MS (30 s), the
  // local resume mirror in between every PROGRESS_LOCAL_MIRROR_MS (5 s).
  const now = Date.now();
  followListeningForReview(!!status.playing, now);
  if (status.playing && currentId) {
    if (now - lastSavedAt > PROGRESS_SERVER_SAVE_MS) {
      lastSavedAt = now;
      lastMirroredAt = now;
      void persist(clampedPosition);
    } else if (now - lastMirroredAt > PROGRESS_LOCAL_MIRROR_MS) {
      lastMirroredAt = now;
      mirrorResumeLocally(currentId, clampedPosition);
    }
  }

  if (status.didJustFinish && currentId && currentId !== lastAutoAdvancedFrom) {
    // Ignore a finish that a just-issued seek produced (Issue 7) — it is not a
    // real end-of-lecture, so it must not mark complete or auto-advance.
    if (Date.now() < seekGuardUntil) return;
    // Remember which track we've handled so a repeated `didJustFinish` for the
    // same ended track can't fire completion / auto-advance twice.
    lastAutoAdvancedFrom = currentId;
    // The track ended — the native player is now in an ENDED state; flag it so
    // the next load recreates the player instead of trying to `replace()` on a
    // dead instance (which would start the next lecture silent).
    justFinished = true;
    // Mark complete (the `true` forces `completed`), but persist the REAL last
    // position — NOT the full duration — so a reopened completed lecture resumes
    // where the user actually was, near the end, instead of being pinned exactly
    // at the end where it can't play (V17 · Problem 1). The resume-adoption guard
    // in loadLectureBody additionally treats a near-end resume as "start fresh".
    void persist(status.currentTime || currentDuration || 0, true);
    invalidateProgressViews();
    s.setPlaying(false);
    // This track is done — drop the auto-start intent; if auto-advance fires
    // below, startPlayer re-arms it for the NEXT track.
    intendPlay = false;
    autoPlayRetries = 0;
    // Auto-advance to the next lecture in the section, if enabled and one exists.
    if (useSettingsStore.getState().autoAdvance && s.nextLectureId) {
      void playLecture(s.nextLectureId);
    }
  }
}

/**
 * Resolve (async) the next lecture in the current section and publish its id to
 * the store, so the "next" control + auto-advance know whether one exists. The
 * `forId` guard discards a stale result if the track changed meanwhile.
 */
function resolveNext() {
  const forId = currentId;
  const sectionId = currentSectionId;
  const order = currentOrder;
  if (!sectionId) {
    store().setNext(null);
    return;
  }
  // Offline, the only playable lectures are downloaded ones — resolve the
  // neighbour from the download manifest instead of a doomed network call
  // (audit F-502), so a downloaded series keeps next + auto-advance working.
  if (!isOnlineSync()) {
    store().setNext(findDownloadedNeighbor(sectionId, order, 'next')?.id ?? null);
    return;
  }
  void getNextLecture(sectionId, order)
    .then((next) => {
      if (currentId !== forId) return;
      store().setNext(next?.id ?? null);
      // Prefetch the next lecture's playback so auto-advance is gapless (V11 · D);
      // skip offline (the fetch would fail — local playback still works without it).
      if (next?.id && isOnlineSync()) prefetchPlayback(next.id);
    })
    .catch(() => {
      // Network resolution failed (flaky signal) — fall back to the manifest
      // neighbour rather than a dead "no next" (F-502).
      if (currentId === forId) {
        store().setNext(findDownloadedNeighbor(sectionId, order, 'next')?.id ?? null);
      }
    });
}

/** Play the resolved next lecture (manual "next" button). No-op at the end. */
export function playNext() {
  const nextId = store().nextLectureId;
  if (nextId) void playLecture(nextId);
}

/**
 * Resolve (async) the previous lecture in the current section and publish its id
 * to the store, so the "previous" control knows whether one exists. Mirror of
 * {@link resolveNext}; the `forId` guard discards a stale result on track change.
 */
function resolvePrev() {
  const forId = currentId;
  const sectionId = currentSectionId;
  const order = currentOrder;
  if (!sectionId) {
    store().setPrev(null);
    return;
  }
  // Offline / failed-fetch manifest fallback — mirror of resolveNext (F-502).
  if (!isOnlineSync()) {
    store().setPrev(findDownloadedNeighbor(sectionId, order, 'prev')?.id ?? null);
    return;
  }
  void getPreviousLecture(sectionId, order)
    .then((prev) => {
      if (currentId === forId) store().setPrev(prev?.id ?? null);
    })
    .catch(() => {
      if (currentId === forId) {
        store().setPrev(findDownloadedNeighbor(sectionId, order, 'prev')?.id ?? null);
      }
    });
}

/** Play the resolved previous lecture (manual "previous" button). No-op at the start. */
export function playPrev() {
  const prevId = store().prevLectureId;
  if (prevId) void playLecture(prevId);
}

/**
 * Section/Home rollups now cache for 5min (P4 perf plan) — refresh them at the
 * natural "the student just stopped listening" moments (pause/stop/finish)
 * rather than on every 5s tick, so a just-updated progress % doesn't look
 * stale if they immediately navigate back to the section.
 *
 * Also invalidates THIS lecture's own `queryKeys.lecture` entry (Phase 3.1 fix):
 * that cache entry embeds `positionSec` (read by `getLecturePlayback`), and it's
 * the SAME entry `playLecture()`'s streaming path seeks to via `ensureQueryData`
 * on the next open. Without this, a pause/stop/finish updates the Home resume
 * card (via the `home` invalidation below) but leaves the player's own
 * resume-seek value pinned to whatever was cached up to 30 minutes ago (or
 * indefinitely across a restart, since a fresh-looking persisted entry never
 * re-prefetches) — the two disagree. Invalidating (rather than refetching here)
 * is enough: `ensureQueryData` respects `isInvalidated` regardless of staleTime,
 * so the NEXT open always re-reads the true server position. Applies identically
 * to guest and signed-in sessions — this is a client-cache fix, not gated on auth.
 */
function invalidateProgressViews() {
  void queryClient.invalidateQueries({ queryKey: queryKeys.home });
  void queryClient.invalidateQueries({ queryKey: ['certificates'] }); // certificate progress
  if (currentSectionId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.section(currentSectionId) });
  }
  if (currentId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.lecture(currentId) });
  }
}

// A resume position this close to the end (or past it) is treated as "the user
// finished — start fresh" rather than resuming (V17 · Problem 1). Resuming that
// near the end would land the fresh player at/after the completion point, which
// re-satisfies the threshold / didJustFinish immediately and leaves playback
// unable to run (the reported "stuck on a completed lecture" bug).
const NEAR_END_RESUME_GUARD_SEC = 15;

/**
 * Clamp a requested deep-link start second against the known duration (audit
 * F-505): an unclamped `?t=` past the end used to be seeked raw by startPlayer
 * — the native player clamps it to the very end, which fires `didJustFinish`
 * with NO seek-guard armed (the guard only covers the exported seekTo), so a
 * hand-crafted `riwaqalilm://player/<id>?t=99999` link instantly marked the
 * lecture completed and auto-advanced. Unknown duration (0) passes through —
 * the completion/auto-advance math is inert without a duration anyway.
 */
function clampStartAt(sec: number, durationSec: number): number {
  const floored = Math.max(0, sec);
  if (durationSec > 0) return Math.min(floored, Math.max(0, durationSec - 1));
  return floored;
}

/**
 * Sanitize a saved resume position against the known duration (V17 · Problem 1):
 * a position within {@link NEAR_END_RESUME_GUARD_SEC} of the end (or beyond it)
 * means the lecture was effectively finished — reopening should replay from the
 * start, not drop the user at the dead end where playback can't start. Any
 * earlier position is returned unchanged so a genuine mid-lecture resume still
 * works. With `durationSec` unknown (0) we can't judge nearness, so pass through.
 */
function sanitizeResumePosition(positionSec: number, durationSec: number): number {
  if (durationSec > 0 && positionSec >= durationSec - NEAR_END_RESUME_GUARD_SEC) return 0;
  return positionSec;
}

/**
 * Reset the per-track progress bookkeeping when a new lecture loads (V11 · C).
 * `lastSavedPos` seeds from the resume position so the first tick's delta is the
 * seconds listened SINCE resuming, not the whole resume offset.
 */
function resetTrackProgress(positionSec: number) {
  lastSavedPos = Math.max(0, Math.round(positionSec));
  hasSavedTrack = false;
  trackCompleted = false;
  // New track hasn't started playing yet — re-arm the auto-start guard for it.
  hasStartedPlaying = false;
  autoPlayRetries = 0;
  // New current track → allow the near-end warm-ahead to fire once for whatever
  // its next lecture turns out to be (resolved async right after this).
  warmedNextFor = null;
}

/** The no-network half of persist(): download sidecar + local resume cache. */
function mirrorResumeLocally(lectureId: string, positionSec: number) {
  updateDownloadPosition(lectureId, positionSec);
  saveResumePosition(lectureId, positionSec);
}

function persist(positionSec: number, finished = false) {
  if (!currentId) return Promise.resolve();
  // ALWAYS save the real last position as the resume point — NEVER pin it to the
  // end of the track on completion (V17 · Problem 1). Completion is reported via
  // the `completed` flag below; overwriting the resume position with the full
  // duration used to make a completed lecture reopen AT THE END, where the
  // adopted server position instantly re-satisfied completion / didJustFinish so
  // playback couldn't run — the reported "stuck after ~90%, only online" bug
  // (offline never reads the server row, so it didn't reproduce there).
  const pos = positionSec;
  // Mirror the resume position into the download sidecar (no-op unless the
  // lecture is downloaded) so it resumes at the same second when played OFFLINE,
  // where the server progress row is unreachable.
  // Also mirror it into the local resume cache — unlike the download sidecar,
  // this covers EVERY lecture (downloaded or streamed-only), closing the gap
  // where a streamed lecture has no local fallback if the persisted query
  // cache goes stale relative to disk across a force-kill.
  mirrorResumeLocally(currentId, pos);

  // Derive everything saveLectureProgress used to fetch (V11 · C — no prev SELECT):
  const posInt = Math.max(0, Math.round(pos));
  const reachedThreshold =
    finished || (currentDuration > 0 && posInt / currentDuration >= COMPLETE_THRESHOLD);
  const justCompleted = reachedThreshold && !trackCompleted;
  if (justCompleted) trackCompleted = true;
  const firstTouch = !hasSavedTrack;
  // Forward movement only, capped — a scrub-forward can't inflate listening time.
  const deltaSec = Math.max(0, Math.min(posInt - lastSavedPos, MAX_LISTEN_TICK_SEC));
  lastSavedPos = posInt;
  hasSavedTrack = true;

  return saveLectureProgress({
    lectureId: currentId,
    positionSec: pos,
    durationSec: currentDuration,
    deltaSec,
    completed: reachedThreshold,
    justCompleted,
    firstTouch,
  })
    .then((newBadges) => {
      // Newly-earned badges surface as celebrations (V20 · §15). Only a
      // completion tick returns any (evaluateBadges runs on justCompleted); the
      // store's server claim keeps each badge's modal to once-ever. Fire-and-forget
      // so a celebration hiccup never affects the playback save.
      for (const b of newBadges ?? []) void celebrate(badgeCelebration(b));
      // A finished lecture is the natural pause for the official store rating
      // window (src/lib/storeReview.ts decides whether it may appear at all);
      // never on top of a badge celebration.
      if (justCompleted && !newBadges?.length) noteReviewMoment();
    })
    .catch(() => {});
}

/** Create a fresh player for `source` with its status + media-control listeners. */
function createPlayer(source: string): AudioPlayer {
  const p = createAudioPlayer({ uri: source }, { updateInterval: 1000 });
  p.addListener('playbackStatusUpdate', onStatus);
  // Lock-screen / notification prev·next (from our expo-audio patch) arrive as a
  // `mediaControlAction` event; route them through the same section-aware
  // controller the in-app buttons use. Event name isn't in expo-audio's types.
  (p.addListener as (name: string, cb: (e: { action?: string }) => void) => void)(
    'mediaControlAction',
    (e) => {
      if (e?.action === 'next') playNext();
      else if (e?.action === 'prev') playPrev();
    },
  );
  return p;
}

/** Fully release the current player (drop its lock-screen session + listeners). */
function teardownPlayer() {
  if (!player) return;
  try {
    player.pause();
  } catch {
    /* ignored */
  }
  try {
    player.setActiveForLockScreen(false);
  } catch {
    /* ignored */
  }
  freeAudio(player);
  player = null;
}

/** Create-or-replace the player for `source`, seek to `positionSec`, and play.
 * `gen` is the caller's load token — after the seek await, a superseded start
 * (rapid track switching, or stop()) bails instead of seeking/playing whatever
 * player instance is current by then. */
async function startPlayer(source: string, positionSec: number, gen: number) {
  // If the previous track reached its natural end, the native player is in an
  // ENDED state that `replace()` + `play()` can't reliably restart from (it goes
  // silent — the same failure stop() avoids by fully releasing). Recreate it from
  // scratch here. A mid-play switch (next/prev while still playing) keeps the
  // cheaper, gapless `replace()` path below.
  if (player && (justFinished || forceFreshPlayer)) {
    teardownPlayer();
  }
  justFinished = false;
  forceFreshPlayer = false;
  if (!player) {
    player = createPlayer(source);
  } else {
    player.replace({ uri: source });
  }
  player.setPlaybackRate(store().rate);
  if (positionSec > 0) {
    try {
      await player.seekTo(positionSec);
    } catch {
      /* seek before load can throw — ignored, status will catch up */
    }
  }
  if (gen !== loadGen || !player) return;
  // We intend this track to play. A freshly-created streaming player may ignore
  // this early play() (source not decoded yet) — onStatus re-issues it once the
  // source is loaded, so an auto-advanced new lecture actually starts instead of
  // sitting paused until a manual tap.
  intendPlay = true;
  autoPlayRetries = 0;
  player.play();
  store().setPlaying(true);
  // Bind/refresh the lock-screen + shade controls for whatever track just loaded.
  syncLockScreen();
}

/**
 * Load (if needed) and play a lecture. Tapping the lecture that's already loaded
 * just toggles play/pause. Resumes from the saved position.
 *
 * Offline-first + fast-start: a DOWNLOADED lecture starts from its local file and
 * cached sidecar IMMEDIATELY — no waiting on the network — then refreshes the
 * section context (next/prev) and the freshest server resume position in the
 * background (seeking forward only). A streaming lecture must await its signed
 * URL, so it still resolves metadata first.
 */
export async function playLecture(lectureId: string, opts?: LoadOpts) {
  if (!lectureId) return;
  if (currentId === lectureId && player) {
    return toggle();
  }
  return loadLecture(lectureId, opts);
}

/**
 * Start a lecture WITHOUT the toggle-if-already-current branch `playLecture`
 * has — safe to fire eagerly the instant a row is tapped, in parallel with the
 * `router.push` to the player screen, rather than waiting for that screen to
 * mount. The player screen's own mount effect calls this too (as a fallback
 * for entry points that don't pre-start it, e.g. a notification deep link);
 * the `pendingId`/`currentId` checks make the second call a no-op instead of
 * re-loading or — worse — pausing what the first call just started.
 */
export function preloadLecture(lectureId: string, opts?: LoadOpts) {
  if (!lectureId) return Promise.resolve();
  if (currentId === lectureId) {
    // Already-current lecture: honor a deep-link start-at second anyway (audit
    // F-507 — a resume-notification tap for the CURRENT lecture used to be
    // silently ignored here). Forward only, same never-rewind contract as the
    // load paths, and clamped the same way (F-505) so a past-the-end t can't
    // near-instantly complete the current lecture either.
    if (opts?.startAtSec != null) {
      const startAt = clampStartAt(opts.startAtSec, currentDuration);
      if (startAt > store().positionSec) void seekTo(startAt);
    }
    return Promise.resolve();
  }
  // Same lecture already loading → share the REAL in-flight promise (F-500) so
  // this caller's .catch sees the load's actual outcome.
  if (pendingId === lectureId && pendingPromise) return pendingPromise;
  return loadLecture(lectureId, opts);
}

/**
 * Called before a lecture starts playing (load or resume). A live «الحلقة»
 * registers here (liveStore) so a lecture never plays on top of it — the app
 * has one audio owner at a time. A hook, not an import: liveStore imports this
 * module.
 */
let beforeLecturePlay: (() => void) | null = null;
export function onBeforeLecturePlay(fn: (() => void) | null): void {
  beforeLecturePlay = fn;
}

async function afterAsking(answer: Promise<boolean>, go: () => void | Promise<void>): Promise<void> {
  if (!(await answer)) return;
  await takeAudio('lecture');
  await go();
}

function loadLecture(lectureId: string, opts?: LoadOpts): Promise<void> {
  // A shared recitation is not cut off by a tap on a lecture: the student is asked first.
  const ask = askFor('lecture');
  if (ask) return afterAsking(ask, () => loadLecture(lectureId, opts));
  beforeLecturePlay?.();
  void takeAudio('lecture');
  // Switching to a genuinely different lecture — pause whatever's currently
  // playing right away. Without this, a NEW lecture that fails to load (e.g.
  // offline and not downloaded) left the OLD one playing silently behind the
  // screen showing the "needs a connection" notice — reported as "opening a
  // different lecture doesn't change anything" while offline.
  if (currentId && currentId !== lectureId && player?.playing) {
    // Save the outgoing track's position first — the last periodic tick can be
    // up to ~5s stale, and that listening progress would otherwise be lost.
    void persist(player.currentTime ?? store().positionSec);
    player.pause();
    store().setPlaying(false);
  }
  const gen = ++loadGen;
  pendingId = lectureId;
  // `p` is assigned synchronously below before the async body can reach its
  // finally block (that's at least one microtask away).
  let p!: Promise<void>;
  p = (async () => {
    try {
      await loadLectureBody(lectureId, gen, opts);
    } finally {
      if (pendingId === lectureId) pendingId = null;
      if (pendingPromise === p) pendingPromise = null;
    }
  })();
  pendingPromise = p;
  // Mark the promise handled so a `void loadLecture(...)`/`void preloadLecture`
  // caller (rows, rails) never produces an unhandled-rejection warning; callers
  // that DO attach .catch (player screen, retry) still see the rejection.
  p.catch(() => {});
  return p;
}

/**
 * Reload the CURRENT track from an internal recovery path (error retry, resume
 * after a natural end, reconnect recovery) — none of these have a caller
 * waiting on the promise, so a reload that itself fails (the network dropped
 * for good mid-retry, say) must surface through the STORE instead (audit
 * F-501). Without this, those paths `void`ed the rejection and the player sat
 * on a stuck spinner / dead pause with `loadError` unset — which also kept the
 * reconnect recovery from ever engaging (its trigger needs loadError/stalled).
 */
function reloadCurrent(lectureId: string, opts?: LoadOpts) {
  loadLecture(lectureId, opts).catch(() => {
    if (currentId !== lectureId) return; // superseded by another track — irrelevant
    // A NEWER load of the same lecture is already in flight (e.g. the user
    // tapped play again while this stale reload's rejection was landing) —
    // let that one own the UI instead of flashing an error over its spinner.
    if (pendingId === lectureId) return;
    const s = store();
    s.setLoading(false);
    s.setPlaying(false);
    if (!s.loadError) s.setLoadError('reload failed');
  });
}

async function loadLectureBody(lectureId: string, gen: number, opts?: LoadOpts) {
  if (!opts?._isErrorRetry) errorRetryCount = 0;
  await ensureAudioMode();
  // A newer load superseded us while awaiting audio-mode setup — abandon this
  // one so it can't commit a stale track over the newer one (rapid switching).
  if (gen !== loadGen) return;

  const localUri = opts?._stream ? null : localUriFor(lectureId);
  const meta = localUri ? readDownloadMeta(lectureId) : null;

  // ── Fast path: downloaded + cached sidecar → start now, refresh later. ──
  if (localUri && meta) {
    let positionSec = meta.positionSec ?? 0;
    // Also consult the local resume cache — it can be more current than the
    // download sidecar (e.g. this lecture was streamed before ever being
    // downloaded) — take whichever is larger, never rewind.
    const localResume = readResumePosition(lectureId);
    if (localResume && localResume.positionSec > positionSec) {
      positionSec = localResume.positionSec;
    }
    // A near-the-end saved position means the lecture was finished — replay from
    // the start rather than resuming into the dead end (V17 · Problem 1).
    positionSec = sanitizeResumePosition(positionSec, meta.durationSec);
    // A resume deep-link may ask to open ahead; honor it (clamped — F-505),
    // never rewind (§8).
    if (opts?.startAtSec != null) {
      const startAt = clampStartAt(opts.startAtSec, meta.durationSec);
      if (startAt > positionSec) positionSec = startAt;
    }
    // Replay-from-start (toggling play on a lecture that ran to its end) wins
    // over every resume source above.
    if (opts?.restart) positionSec = 0;

    currentId = lectureId;
    currentDuration = meta.durationSec;
    // Seed the section context from the download sidecar (audit F-502) so
    // next/prev + auto-advance can resolve OFFLINE below; the background
    // refresh replaces it with the server truth when reachable. Older sidecars
    // predate these fields — they degrade to the old "unknown" behavior.
    currentSectionId = meta.sectionId ?? null;
    currentOrder = meta.order ?? 0;
    lastSavedAt = Date.now();
    // The new track is now current — clear the auto-advance guard so THIS track
    // (including a replay of the same id) can auto-advance when it finishes.
    lastAutoAdvancedFrom = null;
    resetTrackProgress(positionSec);

    store().setTrack({
      id: lectureId,
      title: meta.title,
      sheikhName: meta.sheikhName,
      durationSec: meta.durationSec,
      positionSec,
    });
    store().setLoading(true);
    void startPlayer(localUri, positionSec, gen);

    // Offline: the background refresh below will fail silently, which used to
    // leave next/prev disabled and auto-advance dead even with the WHOLE
    // section downloaded (audit F-502). Resolve neighbours now from the
    // download manifest via the sidecar's section context; the online refresh
    // re-resolves against the server when it lands.
    if (!isOnlineSync()) {
      resolveNext();
      resolvePrev();
    }

    // Refresh section context (enables next/prev) + adopt the server resume
    // position if it's AHEAD. Fails silently offline — local playback is enough.
    void getLecturePlayback(lectureId)
      .then((data) => {
        if (currentId !== lectureId) return; // track changed meanwhile
        currentSectionId = data.sectionId;
        currentOrder = data.order;
        if (data.durationSec > 0) currentDuration = data.durationSec;
        resolveNext();
        resolvePrev();
        // Never let the server's resume position yank a deliberate
        // replay-from-start back, nor let a near-the-end (finished) position drop
        // playback at the dead end where it can't run (V17 · Problem 1).
        const here = player?.currentTime ?? positionSec;
        const serverResume = sanitizeResumePosition(data.positionSec, currentDuration);
        if (!opts?.restart && serverResume > here) void seekTo(serverResume);
      })
      .catch(() => {});
    return;
  }

  // Phase 3.7 fast-fail: offline + never downloaded → below, `ensureQueryData`
  // would still attempt a REAL network round-trip (`networkMode: 'offlineFirst'`
  // makes the first attempt regardless of connectivity) that has no timeout
  // wired anywhere, so it can hang far longer than reads as "perpetual" to a
  // waiting user before it finally rejects. Failing fast here instead makes the
  // player screen's existing `.catch(() => setUnavailable(true))` (app/player/[id].tsx)
  // show the calm "needs a connection" notice immediately instead of a
  // blank/spinning player. A DOWNLOADED lecture never reaches this line — it
  // already returned via the fast path above.
  // The cached state can be stale after a long background (a missed "back
  // online" event), so re-read the real state before refusing.
  if (!localUri && !isOnlineSync() && !(await refreshOnline())) {
    throw new Error('offline and lecture not downloaded');
  }

  // ── Streaming path: needs the signed URL, so resolve metadata first. ──
  let title: string;
  let sheikhName: string | null;
  let durationSec: number;
  let positionSec: number;
  let source: string;
  let sectionId: string | null = null;
  let order = 0;

  try {
    // Reuse a freshly prefetched entry (gapless auto-advance / instant resume);
    // a stale or persisted entry is past the staleTime so it refetches a fresh
    // signed URL. Same cache entry the player screen reads (queryKeys.lecture).
    let data = await withTimeout(
      queryClient.ensureQueryData({
        queryKey: queryKeys.lecture(lectureId),
        queryFn: () => getLecturePlayback(lectureId),
        staleTime: LECTURE_PLAYBACK_STALE,
      }),
      PLAYBACK_FETCH_TIMEOUT_MS,
    );
    // Kept without a link (it was refused then): asked for anew. An empty one is never given to the player.
    if (!localUri && !data.audioUrl) {
      data = await withTimeout(
        queryClient.fetchQuery({ queryKey: queryKeys.lecture(lectureId), queryFn: () => getLecturePlayback(lectureId), staleTime: 0 }),
        PLAYBACK_FETCH_TIMEOUT_MS,
      );
      if (!data.audioUrl) throw new Error('lecture has no audio link');
    }
    title = data.title;
    sheikhName = data.sheikhName;
    durationSec = data.durationSec;
    positionSec = data.positionSec;
    source = localUri ?? data.audioUrl;
    sectionId = data.sectionId;
    order = data.order;
  } catch (err) {
    // Offline fallback: play from disk using the cached metadata sidecar (only
    // reached when the sidecar was missing above, e.g. a pre-sidecar download).
    if (!localUri || !meta) throw err;
    title = meta.title;
    sheikhName = meta.sheikhName;
    durationSec = meta.durationSec;
    positionSec = meta.positionSec ?? 0;
    source = localUri;
  }

  // The signed-URL round-trip is the widest await in the load — a newer tap or
  // auto-advance may have superseded us while it was in flight. Bail before
  // committing so the stale lecture never clobbers the newer one (or plays over
  // it). This is the race the load token above exists for.
  if (gen !== loadGen) return;

  // Streamed-only lectures have no local sidecar (downloads.ts) to fall back
  // on if the query cache served a stale pre-force-kill position — consult
  // the resume cache here too and take whichever is larger, never rewind.
  const localResume = readResumePosition(lectureId);
  if (localResume && localResume.positionSec > positionSec) {
    positionSec = localResume.positionSec;
  }
  // A near-the-end saved position means the lecture was finished — replay from
  // the start rather than resuming into the dead end (V17 · Problem 1).
  positionSec = sanitizeResumePosition(positionSec, durationSec);

  if (opts?.startAtSec != null) {
    // Clamped against the known duration (F-505); forward only, never rewind.
    const startAt = clampStartAt(opts.startAtSec, durationSec);
    if (startAt > positionSec) positionSec = startAt;
  }
  // Replay-from-start wins over every resume source above.
  if (opts?.restart) positionSec = 0;

  currentId = lectureId;
  currentDuration = durationSec;
  currentSectionId = sectionId;
  currentOrder = order;
  lastSavedAt = Date.now();
  // The new track is now current — clear the auto-advance guard so THIS track
  // (including a replay of the same id) can auto-advance when it finishes.
  lastAutoAdvancedFrom = null;
  resetTrackProgress(positionSec);

  store().setTrack({ id: lectureId, title, sheikhName, durationSec, positionSec });
  store().setLoading(true);
  resolveNext();
  resolvePrev();
  await startPlayer(source, positionSec, gen);
}

export function toggle() {
  if (!player) return;
  if (player.playing) {
    // Deliberate pause — stop the auto-start guard so it never re-plays behind
    // the user's back.
    intendPlay = false;
    player.pause();
    store().setPlaying(false);
    void persist(player.currentTime ?? store().positionSec);
    invalidateProgressViews();
  } else {
    const ask = askFor('lecture');
    if (ask) return void afterAsking(ask, toggle);
    beforeLecturePlay?.();
    void takeAudio('lecture');
    // Resuming a track that already ran to its natural end: the native player is
    // in an ENDED state where a bare play() is a silent no-op. Reload it fresh
    // from the start so "play" actually replays the finished lecture — reached
    // for the last lecture in a section, or when auto-advance is off.
    if (justFinished && currentId) {
      reloadCurrent(currentId, { restart: true });
      return;
    }
    // The track errored out (e.g. MiniPlayer play tap after a stream failure —
    // it has no retry UI of its own): a bare play() on the dead instance is a
    // silent no-op, so rebuild from where it stopped instead.
    if (store().loadError && currentId) {
      forceFreshPlayer = true;
      reloadCurrent(currentId, { startAtSec: player.currentTime ?? store().positionSec });
      return;
    }
    intendPlay = true;
    autoPlayRetries = 0;
    player.play();
    store().setPlaying(true);
  }
}

export function pause() {
  if (player?.playing) {
    // Deliberate pause — stop the auto-start guard (see toggle).
    intendPlay = false;
    player.pause();
    store().setPlaying(false);
    void persist(player.currentTime ?? store().positionSec);
    invalidateProgressViews();
  }
}

// A recitation, a personal recording or a shared session starting (audioOwner):
// a playing lecture pauses and saves its place; one still loading is dropped,
// or it would start on top of them a moment later.
registerAudioOwner('lecture', {
  isActive: () => !!player?.playing || pendingId !== null || intendPlay,
  stop: () => (player?.playing ? pause() : stop()),
});

/**
 * Close the player entirely (the MiniPlayer ×): persist the final position,
 * stop audio, drop the lock-screen/notification controls, and reset the store
 * so `currentLectureId` becomes null and the MiniPlayer unmounts.
 *
 * The player instance is fully released (not just paused) — a paused player
 * with its lock-screen session torn down was left in a state where the NEXT
 * lecture's `player.replace()` + `.play()` could silently fail to actually
 * produce audio (the JS store said "playing" but nothing came out), reported
 * as "close a lecture, open another, it doesn't play". Releasing it here
 * makes the next `playLecture()` create a brand-new player via
 * `createAudioPlayer`, which always starts from a clean native state.
 */
export function stop() {
  if (player) {
    void persist(player.currentTime ?? store().positionSec);
    invalidateProgressViews();
    try {
      player.pause();
    } catch {
      /* ignored */
    }
    try {
      player.setActiveForLockScreen(false);
    } catch {
      /* ignored */
    }
    freeAudio(player);
  }
  player = null;
  currentId = null;
  currentDuration = 0;
  currentSectionId = null;
  currentOrder = 0;
  pendingId = null;
  pendingPromise = null;
  justFinished = false;
  forceFreshPlayer = false;
  intendPlay = false;
  autoPlayRetries = 0;
  lastAutoAdvancedFrom = null;
  // Invalidate any load still in flight — without this, closing the player
  // while a (slow) lecture load was resolving let that load commit afterwards
  // and start playing a track the user had just dismissed.
  loadGen++;
  store().reset();
}

export async function seekTo(positionSec: number) {
  if (!player) return;
  // If the track has run to its natural end, the native player is in an ENDED
  // state where `seekTo()` + the existing `play()` are silent no-ops — dragging
  // the seek bar (or ±10) then left the player "stuck" (V17 · Problem 1). Revive
  // it the same way `toggle()` does: rebuild fresh from the requested position.
  if (justFinished && currentId) {
    const max = player.duration && player.duration > 0 ? player.duration : currentDuration;
    const target =
      max > 0 ? Math.min(Math.max(0, positionSec), Math.max(0, max - 0.25)) : Math.max(0, positionSec);
    store().setPosition(target);
    reloadCurrent(currentId, { startAtSec: target, restart: target <= 0 });
    return;
  }
  // Clamp to the player's REAL timeline (Issue 7). `player.duration` is the
  // authoritative length once known; `currentDuration` is the best-known value
  // (real once a status carried it, else the DB seed). Staying a hair short of
  // the end keeps a seek from landing exactly at the end and firing
  // `didJustFinish` → unwanted auto-advance.
  const max = player.duration && player.duration > 0 ? player.duration : currentDuration;
  const target =
    max > 0 ? Math.min(Math.max(0, positionSec), Math.max(0, max - 0.25)) : Math.max(0, positionSec);
  seekGuardUntil = Date.now() + 1200;
  store().setPosition(target);
  try {
    await player.seekTo(target);
  } catch {
    /* ignored */
  }
}

export function seekBy(deltaSec: number) {
  const next = Math.max(0, (player?.currentTime ?? store().positionSec) + deltaSec);
  void seekTo(next);
}

export function setRate(rate: PlaybackRate) {
  store().setRate(rate);
  player?.setPlaybackRate(rate);
}

// ── Connectivity recovery ────────────────────────────────────────────────────
// When the network returns after a FULL drop (offline→online edge), recover a
// streamed lecture that couldn't survive it. Weak signal that never went fully
// offline won't fire this — expo-audio's own buffering resumes that case, shown
// meanwhile via `isStalled`. Registered once at module load; the callback runs
// later, so referencing the module state below is safe.
let lastReconnectRecoverAt = 0;
// Floor between two recovery attempts. A borderline signal can report several
// offline→online edges within a few seconds; without this floor each one kicked
// off its own full player rebuild, racing/aborting the previous one and
// producing a visible reload loop instead of one clean recovery.
const RECONNECT_RECOVER_COOLDOWN_MS = 4000;

onReconnect(() => {
  if (!currentId) return;
  const s = store();
  // Recover when: the track errored out, it's sitting stalled (buffer ran dry),
  // or the store intends to play but the native player has silently stopped.
  const shouldRecover =
    s.loadError != null || s.isStalled || (s.isPlaying && !!player && !player.playing);
  if (!shouldRecover) return;
  const now = Date.now();
  if (now - lastReconnectRecoverAt < RECONNECT_RECOVER_COOLDOWN_MS) return;
  lastReconnectRecoverAt = now;
  // Resume from where it stalled (never rewind); rebuild the native player since
  // a stalled/errored instance may not revive via a bare replace().
  const at = player?.currentTime ?? s.positionSec;
  forceFreshPlayer = true;
  reloadCurrent(currentId, { startAtSec: at });
});
