/** What the state must keep true whatever arrives, in whatever order. */
import { EMPTY_SETUP, inOrder, newId, type HifzEvent, type HifzSetup } from '../events';
import { DEFAULT_WIRD, emptyState, fold, sessionEvent } from '../fold';
import { dayPlan, nearPool, type HifzState } from '../plan';
import { G, pageStart, weekday } from '../quran';
import { faces, size, type Segs } from '../segs';

let seed = 11;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
const pick = <T,>(l: readonly T[]) => l[int(0, l.length - 1)];
const shuffle = <T,>(l: readonly T[]) => l.map((x) => [random(), x] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const D = 20800;
const at = (n: number) => newId(1_790_000_000_000 + n * 1000, random);

function story(n: number): { events: HifzEvent[]; setup: HifzSetup } {
  const events: HifzEvent[] = [];
  const ids = Array.from({ length: n + 3 }, (_, i) => at(i));
  for (let i = 0; i < n; i++) {
    const a = int(0, 6100);
    const s: Segs = [[a, a + int(0, 120)]];
    const kind = pick(['new', 'review', 'review', 'test', 'prior', 'remove', 'external', 'random', 'quiz'] as const);
    events.push({
      id: ids[i + 2],
      day: D + Math.floor(i / 4) - (random() < 0.1 ? 1 : 0),
      kind,
      ...(kind === 'remove' ? { rm: s } : kind === 'new' && random() < 0.2 ? { pr: s } : kind === 'new' || kind === 'prior' ? { nw: s } : { ks: s }),
      src: pick(['', 'near', 'far', 'new', 'c:x', 'd:y']),
      self: pick([0, 1, 2, 3] as const),
      edited_at: i,
      deleted: random() < 0.05,
    });
  }
  const setup: HifzSetup = {
    ...EMPTY_SETUP,
    wird: { ...DEFAULT_WIRD, pos: 3000, posFrom: ids[0], near: { on: true, n: 20, k: 4 }, far: { ...DEFAULT_WIRD.far, on: true } },
    cycles: {
      x: { name: '', ranges: [[0, 6235]], any: true, unit: 'juz', mode: 'amount', amt: 1, days: 30, wd: [0, 1, 2, 3, 4, 5, 6], start: D, dup: false, rep: true, shares: Array.from({ length: 6 }, (_, i) => [[i * 40, i * 40 + 39]] as Segs), seen: [], partial: false, from: ids[1], off: [[ids[20], ids[30]]] },
    },
    dates: { y: { a: 10, b: 60, d: D + 3, from: ids[8] } },
  };
  return { events, setup };
}
const print = (s: HifzState) => JSON.stringify({ ...s, rd: Array.from(s.rd) });

test('the order events arrive in changes nothing', () => {
  for (let k = 0; k < 12; k++) {
    const { events, setup } = story(150);
    const one = print(fold(events, setup));
    for (let i = 0; i < 4; i++) expect(print(fold(shuffle(events), setup))).toBe(one);
  }
});

test('a deleted event leaves no trace', () => {
  const { events, setup } = story(80);
  const gone = { ...events[40], deleted: true };
  expect(print(fold([...events.slice(0, 40), gone, ...events.slice(41)], setup))).toBe(
    print(fold(events.filter((e) => e.id !== gone.id), setup)),
  );
});

test('no ayah is ever in two ranges, and the day never asks for more than is memorized', () => {
  for (let k = 0; k < 10; k++) {
    const { events, setup } = story(150);
    const st = fold(events, { ...setup, cycles: {}, dates: {} });
    const sorted = [...st.ranges].sort((x, y) => x.a - y.a);
    sorted.forEach((r, i) => i && expect(r.a).toBeGreaterThan(sorted[i - 1].b));
    const kept = new Set(st.ranges.filter((r) => r.st === 'kept').flatMap((r) => Array.from({ length: r.b - r.a + 1 }, (_, i) => r.a + i)));
    for (let d = D + 38; d < D + 45; d++) {
      const seen = new Set<number>();
      for (const x of dayPlan(st, d).items.filter((i) => i.k !== 'new'))
        for (const [a, b] of x.segs)
          for (let g = a; g <= b; g++) {
            expect(kept.has(g)).toBe(true);
            expect(seen.has(g)).toBe(false);
            seen.add(g);
          }
    }
  }
});

test('a paused cycle counts nothing while it is paused', () => {
  const [a, b, c, d, e] = [0, 1, 2, 3, 4].map(at);
  const { setup } = story(40);
  const cyc = { ...setup.cycles.x, from: a, off: [[b, d]] as [string, string | null][] };
  const review = (id: string, s: Segs): HifzEvent => ({ id, day: D, kind: 'review', ks: s, src: 'c:x', edited_at: 0 });
  const st = fold([review(c, [[0, 39]]), review(e, [[40, 79]])], { ...EMPTY_SETUP, cycles: { x: cyc } });
  expect(st.cycles[0].seen).toEqual([[40, 79]]);
  expect(st.cycles[0].on).toBe(true);
  const open = fold([], { ...EMPTY_SETUP, cycles: { x: { ...cyc, off: [[b, null]] } } });
  expect(open.cycles[0].on).toBe(false);
});

test('what happened before a cycle was made does not count for it', () => {
  const [a, b] = [0, 1].map(at);
  const { setup } = story(40);
  const st = fold([{ id: a, day: D, kind: 'review', ks: [[0, 39]], edited_at: 0 }], { ...EMPTY_SETUP, cycles: { x: { ...setup.cycles.x, from: b, off: [] } } });
  expect(st.cycles[0].seen).toEqual([]);
});

test('the near window stops at a gap wider than one page', () => {
  const st = emptyState();
  st.rv = { ...DEFAULT_WIRD, dir: 'fwd', pos: pageStart(105) - 1, near: { on: true, n: 10, k: 2 } };
  const range = (a: number, b: number) => ({ a, b, st: 'kept' as const, str: 0.5, last: D });
  const last = range(pageStart(103), pageStart(105) - 1);
  st.ranges = [range(pageStart(95), pageStart(102) - 1), last];
  expect(faces(nearPool(st))).toBeCloseTo(9, 3); // one page missing: still joined
  st.ranges = [range(pageStart(95), pageStart(101) - 1), last];
  expect(faces(nearPool(st))).toBeCloseTo(2, 3);
});

test('a session is split into what is new and what was already memorized', () => {
  const st = emptyState();
  st.ranges = [{ a: G(67, 1), b: G(67, 10), st: 'kept', str: 0.5, last: D }];
  const e = sessionEvent(st, { id: 'x', day: D, kind: 'new', a: G(67, 5), b: G(67, 15), status: 'kept' });
  expect([size(e.nw!), size(e.ks!)]).toEqual([5, 6]);
});

test('ids sort in the order they are made, also within one millisecond', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => newId(1_800_000_000_000 + (i >> 11), random));
  expect([...ids].sort()).toEqual(ids);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(inOrder({ id: ids[0], day: 2 } as HifzEvent, { id: ids[1], day: 1 } as HifzEvent)).toBeGreaterThan(0);
});

test('2026-12-17 is a Thursday', () => {
  expect(weekday(Date.UTC(2026, 11, 17) / 864e5)).toBe(4);
});

test('5000 events over years stay fast', () => {
  const events = Array.from({ length: 5000 }, (_, i): HifzEvent => {
    const a = (i * 911) % 6100;
    return { id: at(i), day: D + Math.floor(i / 5), kind: i % 9 ? 'review' : 'new', ...(i % 9 ? { ks: [[a, a + 30]] } : { nw: [[a, a + 30]] }), src: 'far', self: 2, edited_at: 0 };
  });
  const t = performance.now();
  fold(events, story(40).setup);
  expect(performance.now() - t).toBeLessThan(1000); // the ranges version took minutes; a phone's own limit is checked on the phone
});
