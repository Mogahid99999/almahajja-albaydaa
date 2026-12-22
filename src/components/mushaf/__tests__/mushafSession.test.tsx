/**
 * The session layer of the mushaf page: hiding a word keeps its place, revealing
 * one redraws it alone, and a page without a session carries none of it.
 */
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('@/mushaf/qcfFonts', () => ({
  qcfFamily: (p: number) => `QCF_P${p}`,
  isPageFontLoaded: () => true,
  ensurePageFont: () => Promise.resolve(),
}));

import { EXCEPTIONS, wordsOfPieces } from '@/hifz/linePieces';
import { lookOf, WordMask, type WordRef } from '@/hifz/wordMask';
import { pageLines, type Token } from '@/mushaf/quran';

import { MushafPage } from '../MushafPage';

const PAGE = 205;
const lines = pageLines(PAGE);
const count = (tokens: Token[]) => tokens.reduce((n, t) => n + (t.k === 'n' ? 1 : t.to - t.from + 1), 0);
const li = lines.findIndex((l) => l.t === 'x' && l.tokens[0].k === 'w');
const first = (lines[li] as { tokens: Token[] }).tokens[0] as Extract<Token, { k: 'w' }>;
const pieces = (extra = 0) =>
  Array.from({ length: 604 }, (_, p) =>
    Array.from({ length: 15 }, (_, l) => {
      const line = p === PAGE - 1 ? lines[l] : undefined;
      const n = line?.t === 'x' ? count(line.tokens) + (l === li ? extra : 0) : 1;
      return Array.from({ length: n }, (_, i) => `G${l}-${i}`).join(' ');
    }),
  );
const glyphs = (extra = 0) => ({ v: 1, fx: { width: 340, font: 21, gap: 2 }, shrink: {}, pages: pieces(extra) });
const text = Array.from({ length: 6236 }, (_, g) => Array.from({ length: 130 }, (_, w) => `k${g}_${w}`).join(' '));
const base = { page: PAGE, level: 0, text, packUri: 'file:///pack', width: 360, height: 640 };
type Node = { parent: Node | null; props: { style?: object } };
/** Nothing of the word is drawn. A «transparent» colour does not count: Android draws it black. */
const isInvisible = (node: Node | null): boolean =>
  !!node && ((StyleSheet.flatten(node.props.style || {}) as { opacity?: number } | undefined)?.opacity === 0 || isInvisible(node.parent));

test.each(['simple', 'flex', 'print'] as const)('%s: a hidden word keeps its place and a tap names it', async (mode) => {
  const mask = new WordMask((g, w) => (g === first.g && w === first.from ? 'hidden' : 'plain'));
  const onWord = jest.fn();
  const session = { mask, onWord };
  const view = await render(<MushafPage {...base} glyphs={glyphs()} mode={mode} session={session} />);
  const label = mode === 'print' ? `G${li}-0` : `k${first.g}_${first.from}`;
  // Two texts: the unseen copy that sizes the box, then the word itself.
  expect(isInvisible(view.getAllByText(label, { includeHiddenElements: true }).at(-1) as unknown as Node)).toBe(true);
  await fireEvent.press(view.getByLabelText('كلمة مخفية'));
  expect(onWord).toHaveBeenCalledWith([[first.g, first.from]]);
  await act(async () => mask.set([[first.g, first.from]], 'plain'));
  expect(view.queryByLabelText('كلمة مخفية')).toBeNull();
  expect(isInvisible(view.getAllByText(label, { includeHiddenElements: true }).at(-1) as unknown as Node)).toBe(false);
});

test('revealing one word reads the state of that word only', async () => {
  const mask = new WordMask(() => 'hidden');
  const session = { mask };
  await render(<MushafPage {...base} glyphs={glyphs()} mode="simple" session={session} />);
  const read = jest.spyOn(mask, 'get');
  await act(async () => mask.set([[first.g, first.from]], 'plain'));
  const others = read.mock.calls.filter(([g, w]) => g !== first.g || w !== first.from);
  expect(others).toEqual([]);
});

test('a printed line whose pieces do not match the text is hidden and revealed whole', async () => {
  const mask = new WordMask((g, w) => (g === first.g && w === first.from ? 'hidden' : 'plain'));
  const onWord = jest.fn();
  const session = { mask, onWord };
  const view = await render(<MushafPage {...base} glyphs={glyphs(1)} mode="print" session={session} />);
  const n = count((lines[li] as { tokens: Token[] }).tokens) + 1;
  expect(view.getAllByLabelText('كلمة مخفية')).toHaveLength(n);
  await fireEvent.press(view.getAllByLabelText('كلمة مخفية')[0]);
  const refs = onWord.mock.calls[0][0] as WordRef[];
  expect(refs.length).toBeGreaterThan(1);
  await act(async () => mask.set(refs, 'plain'));
  expect(view.queryAllByLabelText('كلمة مخفية')).toEqual([]);
});

test('lookOf: hidden wins, then a stumble', () => {
  const mask = new WordMask();
  mask.set([[0, 1]], 'stumble');
  mask.set([[0, 2]], 'outside');
  expect(lookOf(mask, [[0, 0], [0, 1], [0, 2]])).toBe('stumble');
  mask.set([[0, 3]], 'hidden');
  expect(lookOf(mask, [[0, 1], [0, 3]])).toBe('hidden');
  mask.reset();
  expect(lookOf(mask, [[0, 1], [0, 3]])).toBe('plain');
});

test('the ten known lines: each word is on exactly the pieces that print it', () => {
  for (const [page, [line, at]] of Object.entries(EXCEPTIONS)) {
    const l = pageLines(+page)[line - 1] as { tokens: Token[] };
    const refs = l.tokens.flatMap((t): (WordRef | null)[] =>
      t.k === 'n' ? [null] : Array.from({ length: t.to - t.from + 1 }, (_, i) => [t.g, t.from + i] as const),
    );
    const joined = wordsOfPieces(+page, line, refs, refs.length - 1);
    expect(joined).toHaveLength(refs.length - 1);
    expect(joined[at]).toEqual([refs[at], refs[at + 1]]);
    expect(joined.flatMap((x): readonly (WordRef | null)[] => x ?? [null])).toEqual(refs);
    const cut = wordsOfPieces(+page, line, refs, refs.length + 1);
    expect(cut).toHaveLength(refs.length + 1);
    expect([cut[at], cut[at + 1]]).toEqual([[refs[at]], [refs[at]]]);
    expect(cut.filter((_, i) => i !== at).flatMap((x): readonly (WordRef | null)[] => x ?? [null])).toEqual(refs);
  }
});
