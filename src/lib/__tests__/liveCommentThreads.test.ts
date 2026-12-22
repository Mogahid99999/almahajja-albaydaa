/**
 * src/lib/liveCommentThreads.ts — Facebook-style threads in the live comments
 * sheet (0184): replies under their comment, oldest first; a reply whose
 * comment isn't loaded (outside the 500 window) still shows, as a comment.
 */
import type { LiveComment } from '@/api/liveComments';
import { groupThreads, replyTarget } from '@/lib/liveCommentThreads';

function c(id: string, at: string, over: Partial<LiveComment> = {}): LiveComment {
  return { id, kind: 'comment', text: 'نص', name: 'أحمد', gender: 'm', answered: false, at, ...over };
}
const T = (s: number) => `2026-12-14T18:00:${String(s).padStart(2, '0')}.000Z`;

test('replies are nested under their comment in time order', () => {
  const list = [c('a', T(1)), c('b', T(2)), c('r2', T(4), { parent: 'a' }), c('r1', T(3), { parent: 'a' })];
  expect(groupThreads(list).map((t) => [t.comment.id, t.replies.map((r) => r.id)])).toEqual([
    ['a', ['r1', 'r2']],
    ['b', []],
  ]);
});

test('an orphan reply shows as a comment', () => {
  const list = [c('r9', T(5), { parent: 'gone' }), c('b', T(6))];
  expect(groupThreads(list).map((t) => t.comment.id)).toEqual(['r9', 'b']);
});

test('replying to a reply targets its top comment and mentions the person', () => {
  const top = c('a', T(1));
  const reply = c('r1', T(2), { parent: 'a', name: 'خالد' });
  expect(replyTarget(top)).toEqual({ parentId: 'a', mention: null, label: 'أحمد' });
  expect(replyTarget(reply)).toEqual({ parentId: 'a', mention: 'خالد', label: 'خالد' });
  expect(replyTarget(c('n', T(3), { name: null }))).toEqual({ parentId: 'n', mention: null, label: 'تعليق' });
  expect(replyTarget(c('q', T(4), { name: null, kind: 'question' }))).toEqual({ parentId: 'q', mention: null, label: 'سؤال' });
});
