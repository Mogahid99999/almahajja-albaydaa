/**
 * «التعليقات والأسئلة أثناء البث» — the PURE list logic behind the room's
 * comments cache (src/hooks/useLiveComments.ts). No React, no TanStack: the
 * hook feeds every server read and every LiveKit data message (topic
 * "comments", src/api/liveComments.ts parseCommentsMessage) through
 * {@link applyCommentsMessage}.
 *
 * The list is kept OLDEST FIRST (as get_live_comments returns it) and never
 * longer than {@link MAX_LIVE_COMMENTS} (the newest are kept — the server's own
 * read window).
 */
import type { LiveComment, LiveCommentsMessage, LiveCommentsState } from '@/api/liveComments';

/** Same window as get_live_comments (the 500 newest). */
export const MAX_LIVE_COMMENTS = 500;

/** The newest {@link MAX_LIVE_COMMENTS}; the same array when already short enough. */
export function capComments(list: readonly LiveComment[]): LiveComment[] {
  const arr = list as LiveComment[];
  return arr.length > MAX_LIVE_COMMENTS ? arr.slice(arr.length - MAX_LIVE_COMMENTS) : arr;
}

const time = (c: LiveComment) => {
  const t = Date.parse(c.at);
  return Number.isFinite(t) ? t : 0;
};

/**
 * One update → the next list. Returns the SAME array when nothing changed (a
 * repeated delete, an unknown id), so the room doesn't re-render for nothing.
 *  - add: dedupe by id — the author receives his own comment twice (the POST
 *    response with `mine: true`, and the room broadcast without it): the copies
 *    merge and `mine` is kept. A new one lands in time order (normally last).
 *  - del: removed, with its replies (0184).
 *  - ans: «تمت الإجابة» on / off.
 *  - edit (0182): the author's new text in place (same id, same time, «معدّل»);
 *    an unknown id is ignored (the next read has it).
 *  - closed (0182), pin (0183): not a list change (see {@link applyStateMessage}).
 */
export function applyCommentsMessage(list: readonly LiveComment[], msg: LiveCommentsMessage): LiveComment[] {
  const arr = list as LiveComment[];
  switch (msg.t) {
    case 'add': {
      const c = msg.c;
      const i = arr.findIndex((x) => x.id === c.id);
      if (i >= 0) {
        const old = arr[i];
        const merged: LiveComment = { ...old, ...c };
        if (old.mine || c.mine) merged.mine = true;
        const next = arr.slice();
        next[i] = merged;
        return next;
      }
      const t = time(c);
      let at = arr.length;
      while (at > 0 && time(arr[at - 1]) > t) at--;
      const next = arr.slice();
      next.splice(at, 0, c);
      return capComments(next);
    }
    case 'del': {
      // 0184: a comment's replies go with it (the server deletes them too).
      if (!arr.some((x) => x.id === msg.id || x.parent === msg.id)) return arr;
      return arr.filter((x) => x.id !== msg.id && x.parent !== msg.id);
    }
    case 'edit': {
      const i = arr.findIndex((x) => x.id === msg.c.id);
      if (i < 0) return arr;
      const old = arr[i];
      if (old.text === msg.c.text && !!old.edited === !!msg.c.edited) return arr;
      const next = arr.slice();
      next[i] = { ...old, text: msg.c.text, edited: msg.c.edited ?? true };
      return next;
    }
    case 'ans': {
      const i = arr.findIndex((x) => x.id === msg.id);
      if (i < 0 || arr[i].answered === msg.answered) return arr;
      const next = arr.slice();
      next[i] = { ...arr[i], answered: msg.answered };
      return next;
    }
    default:
      return arr;
  }
}

/**
 * The staff badge: comments nobody opened the list for yet — neither my own,
 * nor any id already seen. A deleted comment simply leaves the list (and the count).
 */
export function countUnseen(list: readonly LiveComment[], seen: ReadonlySet<string>): number {
  let n = 0;
  for (const c of list) if (!c.mine && !seen.has(c.id)) n++;
  return n;
}

/**
 * Owner 2026-11-23: everyone sees how many comments are new, not only staff.
 * A listener does not read the list before first opening it (LOAD V25), so
 * the count comes from the room's own messages instead: the ids that arrived
 * while in the room (a delete takes one back). Never my own. Returns the SAME
 * set when nothing changed.
 */
export function applyArrival(ids: ReadonlySet<string>, msg: LiveCommentsMessage): ReadonlySet<string> {
  if (msg.t === 'add') {
    if (msg.c.mine || ids.has(msg.c.id)) return ids;
    return new Set(ids).add(msg.c.id);
  }
  if (msg.t === 'del' && ids.has(msg.id)) {
    const next = new Set(ids);
    next.delete(msg.id);
    return next;
  }
  return ids;
}

/** How many arrived ids were not seen yet. */
export function countUnseenIds(ids: ReadonlySet<string>, seen: ReadonlySet<string>): number {
  let n = 0;
  for (const id of ids) if (!seen.has(id)) n++;
  return n;
}

/** No state read yet: open comments, nothing pinned. */
export const EMPTY_COMMENTS_STATE: LiveCommentsState = { closed: false, pinned: null };

/**
 * One update → the room's comments state (0182 closed, 0183 pinned). Returns the
 * SAME object when nothing changed.
 *  - closed: the flag only (the pin stays).
 *  - pin: the new pinned comment, or none.
 *  - del of the pinned comment: no pin (the server cleared it too).
 *  - edit of the pinned comment: its new text («معدّل»).
 */
export function applyStateMessage(
  state: LiveCommentsState | undefined,
  msg: LiveCommentsMessage,
): LiveCommentsState {
  const cur = state ?? EMPTY_COMMENTS_STATE;
  switch (msg.t) {
    case 'closed':
      return cur.closed === msg.closed ? cur : { ...cur, closed: msg.closed };
    case 'pin':
      if (cur.pinned === null && msg.c === null) return cur;
      return { ...cur, pinned: msg.c };
    case 'del':
      return cur.pinned?.id === msg.id ? { ...cur, pinned: null } : cur;
    case 'edit':
      if (cur.pinned?.id !== msg.c.id) return cur;
      if (cur.pinned.text === msg.c.text && !!cur.pinned.edited === !!msg.c.edited) return cur;
      return { ...cur, pinned: { ...cur.pinned, text: msg.c.text, edited: msg.c.edited ?? true } };
    default:
      return cur;
  }
}
