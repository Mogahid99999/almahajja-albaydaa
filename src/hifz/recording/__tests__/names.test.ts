/** The name of a file is all that is left after the app is installed again. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { suraStart } from '../../engine/quran';
import { dayOf } from '../../model/words';
import { fileName, readName } from '../names';

test('every sura: the name says the day, the time and the passage, and is read back', () => {
  const at = new Date(2026, 11, 17, 14, 30).getTime();
  for (let s = 0; s < 114; s++) {
    const a = suraStart(s);
    for (const b of [a, s < 113 ? suraStart(s + 1) : a + 5]) {
      const name = fileName({ id: '0199-abcd-ef12c', a, b, at });
      expect(name).toMatch(/^2026-12-17_1430_[^/\\:*?"<>|]+_ef12c\.aac$/);
      expect(readName(name)).toEqual({ a, b, at, day: dayOf(new Date(at)), tail: 'ef12c' });
    }
  }
});
test('a copy the phone renamed is still ours, and anything else is not', () => {
  const name = fileName({ id: 'ab12c', a: 5241, b: 5250, at: 0 });
  expect(readName(name.replace('.aac', ' (1).aac'))?.a).toBe(5241);
  for (const x of ['المجلس الأول.mp3', '2026-12-17_1430_115-x-001_ab12c.aac', '2026-12-17_1430_001-الفاتحة-009_ab12c.aac', '2026-02-31_1430_001-الفاتحة-001_ab12c.aac', name.replace('ab12c', '')]) expect(readName(x)).toBeNull();
});
test('nothing in the recording code can send a file', () => {
  const dir = join(__dirname, '..');
  const code = readdirSync(dir).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
  expect(code).not.toMatch(/fetch\(|XMLHttpRequest|uploadAsync|supabase|@\/api\//);
});
