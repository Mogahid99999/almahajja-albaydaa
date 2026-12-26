/**
 * What the app keeps on the phone of what it has shown, so it opens the same without internet.
 *
 * A page kept is never given up because refreshing it failed. It was: a phone that is connected but
 * gets no internet (a finished bundle, a weak signal) tried to refresh a section once it was half an
 * hour old, the failure marked it as an error, errors were not kept, and at the next opening the
 * section was empty though its lectures were downloaded (students' complaint, 2026-12-26).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/react-query-persist-client';

/**
 * Changed by hand, only when what is kept can no longer be read by the app: it throws all of it away.
 * It was the app's version, so every store update emptied the app until the phone was next connected.
 */
export const KEPT_SHAPE = '1.3.0';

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

/** The server answered that it is no longer there (unpublished, deleted): the one failure that ends it. */
const gone = (e: unknown): boolean => {
  const x = e as { code?: unknown; message?: unknown } | null;
  return x?.code === 'PGRST116' || /^(section|lecture) not found$/.test(String(x?.message ?? ''));
};

export function shouldDehydrateQuery(query: Query): boolean {
  if (query.state.data === undefined) return false; // nothing was ever shown
  if (query.state.status === 'error' && gone(query.state.error)) return false;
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

/** What was shown is written as it was last received, without the failure that came after. */
export function serializeKept(client: PersistedClient): string {
  return JSON.stringify({
    ...client,
    clientState: {
      ...client.clientState,
      queries: client.clientState.queries.map((q) =>
        q.state.status === 'success' ? q : { ...q, state: { ...q.state, status: 'success', error: null, fetchFailureCount: 0, fetchFailureReason: null } },
      ),
    },
  });
}

export const persister = createAsyncStoragePersister({ storage: AsyncStorage, serialize: serializeKept });
