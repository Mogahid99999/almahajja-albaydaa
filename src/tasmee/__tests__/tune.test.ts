/** The dashboard's leniency, exempted words and kinds of notes, live and after the take. */
import type { FollowResult } from '../follow';
import type { Verdict } from '../judge';
import { accept, peek, startLive, step, type LiveMode } from '../live';
import { freeOf, swallowed, tune } from '../tune';

const del = { kind: 'del', exp: 1, got: -1, at: 0 } as never;
const sub = { kind: 'sub', exp: 1, got: 2, at: 0 } as never;
/** Three words of ten sounds; the middle one read badly, by default with four of its sounds lost. */
const res = (over: Partial<FollowResult> = {}): FollowResult => ({
  current: 3, marks: ['ok', 'wrong', 'ok'], diffs: [[10, 0], [10, 4], [10, 0]], solid: [true, false, true], form: [0, 0, 0],
  edits: [[], [del, del, del, del], []], span: [[0, 0], [1, 1], [2, 2]], extraAt: [], extra: 0, ...over,
});
const MS = [100, 200, 300];
const play = (mode: LiveMode, r = res(), n = 3) => {
  let s = startLive(3);
  let buzz = 0;
  for (let i = 0; i < n; i++) {
    const o = step(s, r, MS, mode, 400);
    s = o.state;
    if (o.buzz !== null) buzz++;
  }
  return { s, buzz };
};

describe('words swallowed in fast reading', () => {
  it('only lost sounds, and not too many; a foreign sound is never forgiven', () => {
    expect([undefined, 0, 1, 2].map((d) => swallowed(res(), 1, d))).toEqual([false, false, true, true]);
    const half = res({ diffs: [[10, 0], [10, 5], [10, 0]] });
    expect([1, 2].map((d) => swallowed(half, 1, d))).toEqual([false, true]);
    expect(swallowed(res({ edits: [[], [del, sub], []] }), 1, 2)).toBe(false);
  });
  for (const hold of [true, false]) {
    it(`stops at degree 0 and goes on at degree 1 (hold ${hold})`, () => {
      expect(play({ hold, again: false, lenient: 0 })).toMatchObject({ buzz: 1, s: { words: ['shown', 'slip', hold ? 'hidden' : 'shown'] } });
      const b = play({ hold, again: false, lenient: 1 });
      expect(b.buzz).toBe(0);
      expect(b.s.words).toEqual(['shown', 'shown', 'shown']);
      expect(b.s.slips.size).toBe(0);
    });
    it(`another word in its place still stops him at every degree (hold ${hold})`, () => {
      const r = res({ edits: [[], [sub, sub, del, del], []] });
      for (const lenient of [0, 1, 2] as const) expect(play({ hold, again: false, lenient }, r).buzz).toBe(1);
      // The second degree waits for one result more.
      expect(play({ hold, again: false, lenient: 2 }, r, 2).buzz).toBe(0);
    });
    it(`an exempted word never stops him (hold ${hold})`, () => {
      const b = play({ hold, again: false, free: new Set([1]) }, res({ edits: [[], [sub], []] }));
      expect(b.buzz).toBe(0);
      expect(b.s.words).toEqual(['shown', 'shown', 'shown']);
    });
  }
});

it('«قرأتها صحيحة»: the word is let through and not counted; a word shown to him is not taken back', () => {
  const mode = { hold: true, again: false };
  const { s } = play(mode);
  expect(s.stuck).toBe(1);
  const a = accept(s, 1, 900, mode);
  expect(a).toMatchObject({ stuck: null, next: 2 });
  expect(a.words[1]).toBe('shown');
  expect(a.slips.size).toBe(0);
  const p = peek(s, [1], 900, mode);
  expect(accept(p, 1, 950, mode)).toBe(p);
});

it('exempted words are found where they come in the passage', () => {
  const ws = [{ g: 5, w: 0 }, { g: 5, w: 1 }, { g: 6, w: 1 }];
  expect([...freeOf(ws, [[5, 1], [9, 9]])]).toEqual([1]);
  expect(freeOf(ws, []).size).toBe(0);
});

describe('after the take', () => {
  const madd = { kind: 'madd' } as never;
  const V: Verdict = { marks: ['slip', 'wrong', 'tajweed'], edits: [[sub], [del], []], tajweed: [[madd], [], [madd]] };
  const all = { letters: true, madd: true, lenient: 0 as const };
  it('nothing is changed with the usual settings', () => expect(tune(V, res(), all, new Set())).toEqual(V));
  it('notes turned off are gone, a memorization mistake is not', () => {
    expect(tune(V, res(), { ...all, letters: false }, new Set())).toEqual({ marks: ['tajweed', 'wrong', 'tajweed'], edits: [[], [del], []], tajweed: [[madd], [], [madd]] });
    expect(tune(V, res(), { ...all, madd: false }, new Set()).marks).toEqual(['slip', 'wrong', 'ok']);
    expect(tune(V, res(), { letters: false, madd: false, lenient: 0 }, new Set()).marks).toEqual(['ok', 'wrong', 'ok']);
  });
  it('an exempted or swallowed word has no note', () => {
    expect(tune(V, res(), all, new Set([0, 1, 2])).marks).toEqual(['ok', 'ok', 'ok']);
    expect(tune(V, res(), { ...all, lenient: 1 }, new Set()).marks).toEqual(['slip', 'ok', 'tajweed']);
  });
});
