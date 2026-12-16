/** @jest-environment node */
/** engine.json against the approved text it came from. */
import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';

import data from '../../data/engine.json';
import { AYAH_COUNT, hizbStart, juzStart, PAGE_COUNT, pageStart, RUB } from '../quran';
import { faces, microOf } from '../segs';

test('the weights come from the approved text: every page is 1, the mushaf 604', () => {
  const text = readFileSync(join(__dirname, '../../../../assets/mushaf/hafs-v22.txt'));
  expect(createHash('sha256').update(text).digest('hex')).toBe(data.textSha);
  expect(data.weight).toHaveLength(AYAH_COUNT);
  for (let p = 0; p < PAGE_COUNT; p++) expect(microOf(pageStart(p), pageStart(p + 1) - 1)).toBe(1_000_000);
  expect(faces([[0, AYAH_COUNT - 1]])).toBe(604);
});

test('240 quarters, every mark in the text among them, juz and hizb on them', () => {
  const text = readFileSync(join(__dirname, '../../../../assets/mushaf/hafs-v22.txt'), 'utf8').trim().split('\n');
  expect(RUB).toHaveLength(240);
  text.forEach((t, g) => t.includes('۞') && expect(RUB).toContain(g));
  for (let j = 0; j < 30; j++) expect(juzStart(j)).toBe(hizbStart(j * 2));
});
