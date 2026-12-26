/** Which recording is a word's: its ayah, and the word's place among the words that are recited. */
import { suraStart } from '@/hifz/engine/quran';

import { readIndex, spotOf } from '../words';

it('counts the place by the words of the page, not by marks between them or letters of an opening', () => {
  const g = suraStart(105) + 1; // Quraysh, ayah 2
  // Page words 0, 1, 3 (2 is a mark), and the first word of the next ayah.
  const words = [{ g, w: 0 }, { g, w: 1 }, { g, w: 3 }, { g: g + 1, w: 0 }];
  expect(spotOf(words, 0)).toEqual({ g, n: 1 });
  expect(spotOf(words, 2)).toEqual({ g, n: 3 });
  expect(spotOf(words, 3)).toEqual({ g: g + 1, n: 1 });
  // An opening's letters are several words of the reference on one word of the page: one recording.
  expect(spotOf([{ g: 7, w: 0 }, { g: 7, w: 0 }, { g: 7, w: 0 }, { g: 7, w: 1 }], 2)).toEqual({ g: 7, n: 1 });
  expect(spotOf([{ g: 7, w: 0 }, { g: 7, w: 0 }, { g: 7, w: 0 }, { g: 7, w: 1 }], 3)).toEqual({ g: 7, n: 2 });
});

it('says nothing where the build does not know the server', () => {
  jest.isolateModules(() => {
    jest.doMock('@/lib/env', () => ({ env: { hifzAudioUrl: null, hifzAudioAltUrl: null } }));
    const { canSay } = require('../words') as typeof import('../words');
    expect(canSay()).toBe(false);
  });
  jest.isolateModules(() => {
    jest.doMock('@/lib/env', () => ({ env: { hifzAudioUrl: 'https://example.test', hifzAudioAltUrl: null } }));
    const { canSay } = require('../words') as typeof import('../words');
    expect(canSay()).toBe(true);
  });
});

it('takes an index only when it is whole', () => {
  const pages = Array.from({ length: 604 }, () => [1000, 'abc']);
  expect(readIndex({ version: '1', bytes: 604000, pages })?.version).toBe('1');
  expect(readIndex({ version: '1', pages })?.bytes).toBe(604000);
  expect(readIndex({ version: '1', pages: pages.slice(1) })).toBeNull();
  expect(readIndex({ version: '../x', pages })).toBeNull();
  expect(readIndex(null)).toBeNull();
});
