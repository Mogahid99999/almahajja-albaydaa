import { EMPTY_SETUP, type HifzEvent } from '../../engine/events';
import { targetMax, targetNow, challengeNow } from '../../engine/metrics';
import { juzStart } from '../../engine/quran';
import type { Segs } from '../../engine/segs';
import { fold } from '../../engine/fold';
import { daysOn, offers, progressText, targetText } from '../targets';
import { juzSeg } from '../words';

const T = 20_800;
const build = (E: HifzEvent[]) => fold(E, EMPTY_SETUP);
let n = 0;
const ev = (day: number, x: Partial<HifzEvent>): HifzEvent => ({ id: `e${String(n++).padStart(4, '0')}`, day, kind: 'review', self: 2, edited_at: 0, ...x }) as HifzEvent;
const of = (E: HifzEvent[], wd: number[] = []) => offers(E, build(E), T, wd);

test('the words', () => {
  expect(targetText({ m: 'new', n: 1 })).toBe('حفظ وجه واحد');
  expect(targetText({ m: 'review', n: 40 })).toBe('مراجعة جزأين');
  expect(targetText({ m: 'review', n: 0, seg: juzSeg(30) })).toBe('مراجعة الجزء ٣٠');
  expect(targetText({ m: 'memo', n: 2 })).toBe('جلستا حفظ');
  expect(progressText({ m: 'exams', n: 2 }, 1)).toBe('١ من اختبارين');
  expect(progressText({ m: 'new', n: 5 }, 0.2)).toBe('٠٫٥ من ٥ أوجه');
});

test('a passage counts its own ayat once; an amount, every day anew', () => {
  const seg: [number, number] = [0, 6];
  const E = [ev(T - 1, { ks: [seg] }), ev(T, { ks: [seg] }), ev(T, { ks: [[300, 320]] })];
  expect(targetNow(E, { m: 'review', n: 0, seg }, T - 5, T)).toBeCloseTo(targetMax({ m: 'review', n: 0, seg }));
  expect(targetNow(E, { m: 'review', n: 0, seg }, T + 1, T + 5)).toBe(0);
  expect(targetNow(E, { m: 'days', n: 0 }, T - 5, T)).toBe(2);
  expect(challengeNow(E, { t: { m: 'revs', n: 2 }, from: T - 5, to: T - 1, wd: null }, T)).toBe(1); // ended yesterday
  expect(daysOn(T, 14, [0, 3])).toBe(4);
});

test('offers: gentle for a beginner, and from what is there for the rest', () => {
  expect(of([]).map((o) => o.t)).toEqual([{ m: 'new', n: 2 }, { m: 'days', n: 5 }]);
  // Nearly the whole of the last juz; its end is missing.
  const K: Segs = [[juzStart(29), 6200]];
  const L = of([ev(T - 60, { kind: 'prior', nw: K }), ev(T - 12, { ks: [[juzStart(29), juzStart(29) + 40]] })], [0, 2, 4]);
  expect(L[0].t).toMatchObject({ m: 'new', seg: [6201, 6235] });
  expect(L[0].d).toContain('يكتمل به الجزء ٣٠');
  expect(L.find((o) => o.t.m === 'days')).toMatchObject({ wd: true, t: { n: 6 } });
  expect(L.find((o) => o.t.m === 'review' && o.t.seg)!.t.seg![0]).toBe(juzStart(29) + 41); // left longest
  expect(L.length).toBeLessThanOrEqual(5);
  // The same one is not offered twice.
  expect(offers([], build([]), T, [], [{ m: 'days', n: 3 }]).map((o) => o.t.m)).toEqual(['new']);
});
