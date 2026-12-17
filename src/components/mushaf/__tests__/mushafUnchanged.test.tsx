/**
 * The memorization module draws on the same page component. Read outside a
 * session, the page must be exactly what it was before the module: the digests
 * in the snapshot were written by MushafPage/MushafFrame of commit 75b0e36^.
 */
import { render } from '@testing-library/react-native';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

jest.mock('@/mushaf/qcfFonts', () => ({ qcfFamily: (p: number) => `QCF_P${p}`, isPageFontLoaded: () => true, ensurePageFont: () => Promise.resolve() }));

import { MushafPage } from '../MushafPage';

const text = readFileSync('assets/mushaf/hafs-v22.txt', 'utf8').split(/\r?\n/).slice(0, 6236);
const glyphs = {
  v: 1,
  fx: { width: 340, font: 21, gap: 2 },
  shrink: {},
  pages: Array.from({ length: 604 }, (_, i) => Array.from({ length: 15 }, (_, l) => `W${i + 1}-${l + 1}a W${i + 1}-${l + 1}b`)),
};

test.each(['print', 'simple', 'flex'] as const)('%s pages are drawn as before', async (mode) => {
  const out: Record<string, string> = {};
  for (const [page, level, width, height] of [[1, 0, 360, 640], [2, 0, 393, 800], [50, 1, 320, 568], [187, 2, 360, 640], [262, 3, 360, 640], [604, 0, 360, 640]]) {
    const r = await render(<MushafPage page={page} mode={mode} level={mode === 'flex' ? level : 0} text={text} glyphs={glyphs} packUri="file:///pack" width={width} height={height} />);
    out[page] = createHash('sha256').update(JSON.stringify(r.toJSON(), (k, v) => (typeof v === 'function' ? 'fn' : v))).digest('hex').slice(0, 24);
    await r.unmount();
  }
  expect(out).toMatchSnapshot();
});
