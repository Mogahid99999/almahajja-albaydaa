/** Updates start by themselves at opening, and never over something the student is doing. */
jest.mock('@/hifz/recite/listen', () => ({ useListening: { getState: () => ({ state: 'off' }) } }));
jest.mock('@/stores/liveStore', () => ({ useLiveStore: { getState: () => ({ session: null }) } }));

import { holdsOpening, hrefOf, mayRestart } from '../autoUpdate';

const none = { isChecking: false, isDownloading: false, isUpdatePending: false };

it('starts on any screen that is only looked at', () => {
  for (const path of ['/', '/journey', '/profile', '/search', '/section/12', '/hifz', '/hifz/guide', '/hifz/settings', '/mushaf']) expect(mayRestart(path, false)).toBe(true);
});

it('waits over a recitation, a test, a live lesson, a form or a player', () => {
  for (const path of ['/hifz/session', '/hifz/pair', '/hifz/exam', '/hifz/goal', '/quiz-attempt/4', '/live/5', '/register', '/edit-profile', '/player/3', '/tickets/2', '/lecture-note/1', '/mushaf/read', '/admin']) expect(mayRestart(path, false)).toBe(false);
});

it('waits while something plays, is live or is downloading', () => {
  expect(mayRestart('/', true)).toBe(false);
});

it('keeps the opening screen only for an update, and not for long', () => {
  expect(holdsOpening(none, 100)).toBe(false);
  expect(holdsOpening({ ...none, isDownloading: true }, 5000)).toBe(true);
  expect(holdsOpening({ ...none, isUpdatePending: true }, 5000)).toBe(true);
  expect(holdsOpening({ ...none, isDownloading: true }, 12_000)).toBe(false);
  // No answer from a slow or dead connection: he goes in.
  expect(holdsOpening({ ...none, isChecking: true }, 1000)).toBe(true);
  expect(holdsOpening({ ...none, isChecking: true }, 3000)).toBe(false);
});

it('brings him back to the same screen with its parameters', () => {
  expect(hrefOf('/section/12', { id: '12' })).toBe('/section/12');
  expect(hrefOf('/hifz', { t: 'plans' })).toBe('/hifz?t=plans');
  expect(hrefOf('/', {})).toBe('/');
});
