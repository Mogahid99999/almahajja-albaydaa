/**
 * «الرد على التعليقات» (0184, owner 2026-12-14): Facebook-style threads in the
 * live comments sheet. PURE — no React.
 *
 * One level: the server files a reply to a reply under the top comment, so a
 * thread is a comment + its replies. The input list is oldest first (the
 * comments cache); a reply whose comment isn't in it (outside the 500 window,
 * or a race) is shown as a comment rather than lost.
 */
import type { LiveComment } from '@/api/liveComments';

export type LiveCommentThread = { comment: LiveComment; replies: LiveComment[] };

const time = (c: LiveComment) => {
  const t = Date.parse(c.at);
  return Number.isFinite(t) ? t : 0;
};

export function groupThreads(list: readonly LiveComment[]): LiveCommentThread[] {
  const tops = new Set<string>();
  for (const c of list) if (!c.parent) tops.add(c.id);
  const replies = new Map<string, LiveComment[]>();
  const threads: LiveCommentThread[] = [];
  for (const c of list) {
    if (c.parent && tops.has(c.parent)) {
      const arr = replies.get(c.parent);
      if (arr) arr.push(c);
      else replies.set(c.parent, [c]);
    } else {
      threads.push({ comment: c, replies: [] });
    }
  }
  for (const t of threads) {
    const r = replies.get(t.comment.id);
    if (r) t.replies = r.slice().sort((a, b) => time(a) - time(b));
  }
  return threads;
}

/** What «رد» on this row sends: the top comment's id, and whom to mention («@name »). */
export function replyTarget(c: LiveComment): { parentId: string; mention: string | null; label: string } {
  const label = c.name ?? (c.kind === 'question' ? 'سؤال' : 'تعليق');
  if (c.parent) return { parentId: c.parent, mention: c.name, label };
  return { parentId: c.id, mention: null, label };
}
