/**
 * «التعليقات والأسئلة أثناء البث» — the room's comments (V23, migration 0147),
 * TanStack hooks over src/api/liveComments.ts.
 *
 * Source of truth = the TanStack cache (queryKeys.liveComments — root 'live',
 * never persisted). It is filled by get_live_comments and then kept current by
 * the room's LiveKit data messages (topic "comments"), which liveStore forwards
 * (onLiveComments) — no polling. The read runs whenever the room (re)becomes
 * usable: `enabled` goes false while reconnecting / offline and back to true
 * afterwards, which refetches (staleTime 0) — updates missed while away are
 * picked up. Updates arriving WHILE a read is in flight are replayed on its
 * result, so a comment broadcast mid-read is never lost.
 *
 * The badge («n» new since the list was last opened) keeps the ids already
 * seen per session in a tiny module store — it survives minimising the room.
 * Owner 2026-11-23: everyone gets it. A listener reads no list before first
 * opening it (LOAD V25), so until then it counts the comments that ARRIVED in
 * the room (the data messages) — no extra read.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import {
  blockLiveCommentAuthor,
  deleteLiveComment,
  editLiveComment,
  getLiveComments,
  getLiveCommentsState,
  postLiveComment,
  setLiveCommentAnswered,
  setLiveCommentPinned,
  setLiveCommentsClosed,
  type LiveComment,
  type LiveCommentKind,
  type LiveCommentsMessage,
  type LiveCommentsState,
} from '@/api/liveComments';
import { queryKeys } from '@/constants/queryKeys';
import {
  applyArrival,
  applyCommentsMessage,
  applyStateMessage,
  capComments,
  countUnseen,
  countUnseenIds,
} from '@/lib/liveCommentsCache';
import { onLiveComments } from '@/stores/liveStore';

const EMPTY: readonly LiveComment[] = [];
const NONE: ReadonlySet<string> = new Set();

/** Updates received while a read of that session is in flight (replayed on its result). */
const inflight = new Map<string, Set<LiveCommentsMessage[]>>();

/** Same replay for the state read (0183: a pin broadcast mid-read is not lost). */
const stateInflight = new Map<string, Set<LiveCommentsMessage[]>>();

async function fetchState(sessionId: string): Promise<LiveCommentsState> {
  const buffer: LiveCommentsMessage[] = [];
  let set = stateInflight.get(sessionId);
  if (!set) stateInflight.set(sessionId, (set = new Set()));
  set.add(buffer);
  try {
    const state = await getLiveCommentsState(sessionId);
    return buffer.reduce<LiveCommentsState>(applyStateMessage, state);
  } finally {
    set.delete(buffer);
    if (!set.size) stateInflight.delete(sessionId);
  }
}

async function fetchComments(sessionId: string): Promise<LiveComment[]> {
  const buffer: LiveCommentsMessage[] = [];
  let set = inflight.get(sessionId);
  if (!set) inflight.set(sessionId, (set = new Set()));
  set.add(buffer);
  try {
    const list = await getLiveComments(sessionId);
    return buffer.reduce(applyCommentsMessage, capComments(list));
  } finally {
    set.delete(buffer);
    if (!set.size) inflight.delete(sessionId);
  }
}

/** One update → the room's cached list (and any read in flight) and its state (closed / pinned). */
export function applyLiveCommentsMessage(qc: QueryClient, sessionId: string, msg: LiveCommentsMessage): void {
  // State first: a delete / edit of the pinned comment changes the pin too.
  if (msg.t === 'closed' || msg.t === 'pin' || msg.t === 'del' || msg.t === 'edit') {
    stateInflight.get(sessionId)?.forEach((b) => b.push(msg));
    const key = queryKeys.liveCommentsState(sessionId);
    const old = qc.getQueryData<LiveCommentsState>(key);
    // A delete / edit says nothing about a state never read (no pin to touch).
    if (old !== undefined || msg.t === 'closed' || msg.t === 'pin') {
      const next = applyStateMessage(old, msg);
      if (next !== old) qc.setQueryData(key, next);
    }
  }
  if (msg.t === 'closed' || msg.t === 'pin') return;
  inflight.get(sessionId)?.forEach((b) => b.push(msg));
  qc.setQueryData<LiveComment[]>(queryKeys.liveComments(sessionId), (old) =>
    old ? applyCommentsMessage(old, msg) : old,
  );
}

// ─── «seen» ids for the badge ────────────────────────────────────────────────

type SeenState = {
  sessionId: string | null;
  ids: ReadonlySet<string>;
  /** Ids that arrived by room message (this session) — the count before any list read. */
  arrived: ReadonlySet<string>;
  mark: (sessionId: string, ids: Iterable<string>) => void;
  arrive: (sessionId: string, msg: LiveCommentsMessage) => void;
};

const useSeen = create<SeenState>((set, get) => ({
  sessionId: null,
  ids: NONE,
  arrived: NONE,
  mark: (sessionId, ids) => {
    const cur = get();
    const same = cur.sessionId === sessionId;
    const base = same ? cur.ids : NONE;
    let next: Set<string> | null = null;
    for (const id of ids) {
      if (!base.has(id)) (next ??= new Set(base)).add(id);
    }
    if (next) set(same ? { ids: next } : { sessionId, ids: next, arrived: NONE });
    else if (!same) set({ sessionId, ids: NONE, arrived: NONE });
  },
  arrive: (sessionId, msg) => {
    const cur = get();
    const same = cur.sessionId === sessionId;
    const base = same ? cur.arrived : NONE;
    const next = applyArrival(base, msg);
    if (!same) set({ sessionId, ids: NONE, arrived: next });
    else if (next !== base) set({ arrived: next });
  },
}));

/**
 * The room's list (oldest first) + the unseen count + its state (closed, pinned).
 * `enabled`: read the list (I'm in this room, it is connected, and I need it).
 * `stateEnabled` (0183): read the small state — every listener needs the pinned
 * comment in the room, not only those who opened the list. Defaults to `enabled`.
 * `open`: the sheet is showing (everything in it counts as seen).
 */
export function useLiveComments(
  sessionId: string | null | undefined,
  opts: { enabled: boolean; open: boolean; stateEnabled?: boolean },
) {
  const qc = useQueryClient();
  const id = sessionId ?? '';

  useEffect(() => {
    if (!sessionId) return undefined;
    return onLiveComments((sid, msg) => {
      if (sid !== sessionId) return;
      applyLiveCommentsMessage(qc, sid, msg);
      useSeen.getState().arrive(sid, msg);
    });
  }, [qc, sessionId]);

  const query = useQuery({
    queryKey: queryKeys.liveComments(id),
    queryFn: () => fetchComments(id),
    enabled: opts.enabled && !!sessionId,
    staleTime: 0,
    gcTime: 5 * 60_000,
    retry: 1,
  });
  const comments = query.data ?? EMPTY;

  // 0182 closed / 0183 pinned — read on (re)connect, then kept current by {t:'closed'|'pin'|'del'|'edit'}.
  const state = useQuery({
    queryKey: queryKeys.liveCommentsState(id),
    queryFn: () => fetchState(id),
    enabled: (opts.stateEnabled ?? opts.enabled) && !!sessionId,
    staleTime: 0,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  const seenSession = useSeen((s) => s.sessionId);
  const seenIds = useSeen((s) => s.ids);
  const arrived = useSeen((s) => s.arrived);
  const mark = useSeen((s) => s.mark);
  useEffect(() => {
    if (!opts.open || !sessionId) return;
    if (comments.length) mark(sessionId, comments.map((c) => c.id));
    if (seenSession === sessionId && arrived.size) mark(sessionId, arrived);
  }, [opts.open, sessionId, comments, arrived, seenSession, mark]);

  const listRead = query.data !== undefined;
  const unseen = useMemo(() => {
    if (opts.open) return 0;
    const seen = seenSession === sessionId ? seenIds : NONE;
    if (listRead) return countUnseen(comments, seen);
    return seenSession === sessionId ? countUnseenIds(arrived, seen) : 0;
  }, [opts.open, listRead, comments, seenSession, sessionId, seenIds, arrived]);

  return {
    comments,
    isLoading: query.isLoading,
    isError: query.isError && !query.data,
    refetch: query.refetch,
    unseen,
    closed: state.data?.closed === true,
    pinned: state.data?.pinned ?? null,
  };
}

/** 0183: a moderator pins a comment for everyone (null = clear the pin). */
export function usePinLiveComment(sessionId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string | null) => setLiveCommentPinned(sessionId as string, commentId),
    networkMode: 'always',
    onSuccess: (c) => {
      if (sessionId) applyLiveCommentsMessage(qc, sessionId, { t: 'pin', c });
    },
  });
}

/** Post a comment / question. The stored comment (mine) lands in the list at once. */
export function usePostLiveComment(sessionId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { kind: LiveCommentKind; text: string; anonymous: boolean; parentId?: string }) =>
      postLiveComment({ sessionId: sessionId as string, ...v }),
    networkMode: 'always',
    onSuccess: (c) => {
      if (sessionId) applyLiveCommentsMessage(qc, sessionId, { t: 'add', c });
    },
  });
}

/** 0182: the author edits his own comment; the new text replaces it in the list at once. */
export function useEditLiveComment(sessionId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; text: string }) => editLiveComment(sessionId as string, v.id, v.text),
    networkMode: 'always',
    onSuccess: (c) => {
      if (sessionId) applyLiveCommentsMessage(qc, sessionId, { t: 'edit', c });
    },
  });
}

/** 0182: a moderator closes / reopens the comments of this majlis. */
export function useSetLiveCommentsClosed(sessionId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (closed: boolean) => setLiveCommentsClosed(sessionId as string, closed),
    networkMode: 'always',
    onSuccess: (_d, closed) => {
      if (sessionId) applyLiveCommentsMessage(qc, sessionId, { t: 'closed', closed });
    },
  });
}

export type LiveCommentAction =
  | { type: 'delete'; id: string }
  | { type: 'answered'; id: string; answered: boolean }
  | { type: 'block'; id: string };

/**
 * Delete (the author, or the room's moderators / content managers),
 * «تمت الإجابة», «منع من التعليق». Applied to the list on success (the room
 * broadcast repeats it — harmless).
 */
export function useLiveCommentAction(sessionId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: LiveCommentAction) => {
      const sid = sessionId as string;
      if (a.type === 'delete') await deleteLiveComment(sid, a.id);
      else if (a.type === 'answered') await setLiveCommentAnswered(sid, a.id, a.answered);
      else await blockLiveCommentAuthor(sid, a.id);
    },
    networkMode: 'always',
    onSuccess: (_d, a) => {
      if (!sessionId) return;
      applyLiveCommentsMessage(
        qc,
        sessionId,
        a.type === 'answered' ? { t: 'ans', id: a.id, answered: a.answered } : { t: 'del', id: a.id },
      );
    },
  });
}
