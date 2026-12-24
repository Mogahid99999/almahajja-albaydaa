/** What a word of the page says about itself while the app listens and in the review after it. */
import { render } from '@testing-library/react-native';
import { View } from 'react-native';

import { hafsWord } from '@/components/mushaf/MushafPage';
import { WordMask, type WordLook } from '@/hifz/wordMask';

const WORD = 'قُرَيۡشٍ';
async function said(look: WordLook): Promise<string> {
  const session = { mask: new WordMask(() => look), onWord: () => {} };
  const r = await render(<View>{hafsWord('k', 20, WORD, session, [0, 0])}</View>);
  const all = r.container.queryAll((n) => typeof n.props.accessibilityLabel === 'string');
  const out = all[0].props.accessibilityLabel as string;
  await r.unmount();
  return out;
}

it('the word expected next and the word just slipped stay hidden', async () => {
  expect(await said('next')).toBe('كلمة مخفية');
  expect(await said('shake')).toBe('كلمة مخفية');
  expect(await said('hidden')).toBe('كلمة مخفية');
});

it('a coloured word says what kind of note it carries', async () => {
  expect(await said('red')).toBe(`${WORD}، خطأ في الحفظ`);
  expect(await said('orange')).toBe(`${WORD}، يُرجَّح خطأ في النطق`);
  expect(await said('blue')).toBe(`${WORD}، يُرجَّح خطأ في المد`);
});

it('a word that was not read says so, and a plain word is only itself', async () => {
  expect(await said('faint')).toBe(`${WORD}، لم تُقرأ`);
  expect(await said('plain')).toBe(WORD);
});
