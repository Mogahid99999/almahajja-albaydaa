/**
 * «الرد على التعليقات» (0184, owner 2026-12-14) in the live comments sheet,
 * pinned on the Arabic copy. Mocked at the hook seam (useLiveComments).
 *
 *  - every comment has «رد»; replies sit under their comment;
 *  - «رد» turns the composer into «الرد على <name>» and the post carries parentId;
 *  - replying to a reply files it under the top comment and starts with «@name »;
 *  - more than two replies fold into «عرض n ردود» (the last two stay visible);
 *  - a guest sees no «رد».
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { LiveComment } from '@/api/liveComments';

const mockPost = jest.fn();
jest.mock('@/hooks/useLiveComments', () => ({
  usePinLiveComment: () => ({ mutate: jest.fn(), isPending: false, variables: undefined }),
  usePostLiveComment: () => ({ mutate: mockPost, isPending: false }),
  useLiveCommentAction: () => ({ mutate: jest.fn(), isPending: false, variables: undefined }),
  useEditLiveComment: () => ({ mutate: jest.fn(), isPending: false }),
  useSetLiveCommentsClosed: () => ({ mutate: jest.fn(), isPending: false }),
}));

const mockState: Record<string, unknown> = {};
jest.mock('@/stores/liveStore', () => {
  const useLiveStore = (sel: (s: Record<string, unknown>) => unknown) => sel(mockState);
  useLiveStore.getState = () => mockState;
  return { useLiveStore };
});

import { CommentsSheet, type CommentsWriteState } from '@/components/live/sheets/CommentsSheet';

const T = (s: number) => `2026-12-14T18:00:${String(s).padStart(2, '0')}.000Z`;
function c(id: string, at: string, over: Partial<LiveComment> = {}): LiveComment {
  return { id, kind: 'comment', text: `نص ${id}`, name: 'أحمد', gender: 'm', answered: false, at, ...over };
}

async function renderSheet(comments: LiveComment[], writeState: CommentsWriteState = 'ok') {
  await render(
    <CommentsSheet
      visible
      onClose={jest.fn()}
      sessionId="s1"
      comments={comments}
      isLoading={false}
      isError={false}
      onRetry={jest.fn()}
      writeState={writeState}
      me={{ gender: 'm', hidden: false }}
      myName="عمر"
      canModerate={false}
      onGuestGate={jest.fn()}
    />,
  );
}

beforeEach(() => mockPost.mockReset());

test('«رد» on a comment replies under it', async () => {
  await renderSheet([c('a', T(1)), c('b', T(2), { name: 'سعيد' })]);
  await fireEvent.press(screen.getAllByText('رد')[0]);
  expect(screen.getByText('الرد على أحمد')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('اكتب ردّك'), 'وإياكم');
  await fireEvent.press(screen.getByLabelText('إرسال'));
  expect(mockPost).toHaveBeenCalledWith(
    { kind: 'comment', text: 'وإياكم', anonymous: false, parentId: 'a' },
    expect.anything(),
  );
});

test('replying to a reply goes under the top comment and mentions the person', async () => {
  await renderSheet([c('a', T(1)), c('r1', T(2), { parent: 'a', name: 'خالد', text: 'رد خالد' })]);
  // the reply is shown under its comment
  expect(screen.getByText('رد خالد')).toBeTruthy();
  await fireEvent.press(screen.getAllByText('رد')[1]);
  expect(screen.getByText('الرد على خالد')).toBeTruthy();
  expect(screen.getByDisplayValue('@خالد ')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('اكتب ردّك'), '@خالد آمين');
  await fireEvent.press(screen.getByLabelText('إرسال'));
  expect(mockPost).toHaveBeenCalledWith(
    { kind: 'comment', text: '@خالد آمين', anonymous: false, parentId: 'a' },
    expect.anything(),
  );
});

test('«إلغاء» leaves reply mode', async () => {
  await renderSheet([c('a', T(1))]);
  await fireEvent.press(screen.getByText('رد'));
  await fireEvent.press(screen.getByText('إلغاء'));
  expect(screen.queryByText('الرد على أحمد')).toBeNull();
  expect(screen.getByLabelText('اكتب تعليقاً أو سؤالاً')).toBeTruthy();
});

test('more than two replies fold into «عرض n ردود»', async () => {
  await renderSheet([
    c('a', T(1)),
    c('r1', T(2), { parent: 'a', text: 'الرد الأول' }),
    c('r2', T(3), { parent: 'a', text: 'الرد الثاني' }),
    c('r3', T(4), { parent: 'a', text: 'الرد الثالث' }),
  ]);
  expect(screen.queryByText('الرد الأول')).toBeNull();
  expect(screen.getByText('الرد الثالث')).toBeTruthy();
  await fireEvent.press(screen.getByText('عرض ٣ ردود'));
  expect(screen.getByText('الرد الأول')).toBeTruthy();
  expect(screen.getByText('إخفاء الردود')).toBeTruthy();
});

test('a guest sees no «رد»', async () => {
  await renderSheet([c('a', T(1))], 'guest');
  expect(screen.queryByText('رد')).toBeNull();
});
