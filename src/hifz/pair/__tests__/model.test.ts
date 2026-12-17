import { emptyState } from '../../engine/fold';
import { begin, choose, hear, hiOf, MAX_MARKS, move, pack, seen, swap, toggle, turnsOf, unpack, write, type Msg, type Shared, type Side } from '../model';
import { pageNo, pageSeg } from '../../model/words';
import { acceptChange, saveChange, summaryOf } from '../summary';

const A: [number, number] = [100, 120], B: [number, number] = [300, 305];
const start = () => begin('a', { a: A, b: B });
let n = 0;
const id = () => `m${n++}`;

/** Two phones: what one sends reaches the other when the line is on. */
function two() {
  const at: Record<Side, Shared> = { a: start(), b: start() };
  const wire = (from: Side, m: Msg) => {
    const me = from === 'a' ? 'b' : 'a';
    const got = unpack(pack(m), me) as Msg;
    const r = hear(at[me], me, got as never);
    at[me] = r.s;
    r.send?.forEach((x) => wire(me, x));
    return r;
  };
  const meet = () => (['a', 'b'] as const).forEach((w) => { wire(w, { t: 'hi', fp: '', s: hiOf(at[w]) }); wire(w, { t: 'marks', L: at[w].marks.filter((m) => m.by === w) }); });
  return { at, wire, meet };
}

test('the place belongs to the one reciting, and stays inside their passage', () => {
  const { at, wire } = two();
  at.a = move(at.a, 110);
  expect(wire('a', { t: 'pos', g: 110, turn: 0, go: true }).go).toBe(true);
  expect(at.b).toMatchObject({ g: 110, far: 110 });
  wire('b', { t: 'pos', g: 119, turn: 0 }); // the listener has no say
  expect(at.a.g).toBe(110);
  wire('a', { t: 'pos', g: 500, turn: 0 });
  expect(at.b.g).toBe(110);
  expect(move(at.a, 90)).toMatchObject({ g: 100, far: 110 }); // going back does not undo what was reached
});

test('changing places needs both, and two who propose at once agree', () => {
  const { at, wire } = two();
  at.a = { ...at.a, ask: 'a' };
  expect(wire('a', { t: 'ask', turn: 0 }).asked).toBe(true);
  at.b = swap(at.b);
  wire('b', { t: 'ok', turn: 0 });
  expect(at.a).toMatchObject({ role: 'b', turn: 1, g: 300, ask: null });
  expect(at.a).toEqual(at.b);
  wire('b', { t: 'ok', turn: 0 }); // heard twice
  expect(at.a.turn).toBe(1);

  // At once: each hears the other's proposal after its own.
  const x = two();
  for (const w of ['a', 'b'] as const) x.at[w] = { ...x.at[w], ask: w };
  x.wire('a', { t: 'ask', turn: 0 });
  x.wire('b', { t: 'ask', turn: 0 });
  expect([x.at.a.turn, x.at.b.turn]).toEqual([1, 1]);

  // Taken back, while the other had already agreed.
  const y = two();
  y.at.a = { ...y.at.a, ask: null };
  y.at.b = swap(y.at.b);
  y.wire('b', { t: 'ok', turn: 0 });
  expect(y.at.a.turn).toBe(1);
});

test('after being away the two copies meet: the later turn wins, and nothing marked is lost', () => {
  const { at, wire, meet } = two();
  at.a = move(at.a, 112);
  wire('a', { t: 'pos', g: 112, turn: 0 });
  // Cut off: A recites on, B marks a word, writes a note, and takes a mark back.
  at.a = move(at.a, 118);
  at.b = toggle(at.b, 'b', { g: 105, i: 2 }, id())!.s;
  at.b = write(at.b, 'b', 106, 'راجع الوقف', id())!.s;
  at.b = toggle(at.b, 'b', { g: 107 }, id())!.s;
  at.b = toggle(at.b, 'b', { g: 107 }, id())!.s;
  at.b = swap(at.b);
  meet();
  expect(at.a).toMatchObject({ role: 'b', turn: 1 });
  expect(at.a.turns[0].to).toBe(118); // as far as I know I got
  expect(seen(at.a).map((m) => [m.g, m.i, m.t])).toEqual([[105, 2, undefined], [106, undefined, 'راجع الوقف']]);
  meet();
  expect(seen(at.a)).toHaveLength(2);
});

test('another passage: the turn in hand begins again, and the listener’s own is theirs to choose', () => {
  const { at, wire } = two();
  at.a = move(at.a, 110);
  wire('b', { t: 'seg', a: 400, b: 410 });
  expect(at.a).toMatchObject({ g: 110, seg: { a: A, b: [400, 410] } });
  at.a = choose(at.a, 'a', [200, 210]);
  expect(wire('a', { t: 'seg', a: 200, b: 210 }).go).toBe(true);
  expect(at.b).toMatchObject({ g: 200, far: 200, seg: { a: [200, 210] } });
});

test('what another phone sends is checked, and never speaks for me', () => {
  const bad = (m: unknown) => unpack(typeof m === 'string' ? m : JSON.stringify({ v: 1, ...(m as object) }), 'a');
  expect(bad('{')).toBeNull();
  expect(bad('null')).toBeNull();
  expect(bad(JSON.stringify({ v: 2, t: 'pos' }))).toBe('old');
  expect(bad({ t: 'pos', g: 9999, turn: 0 })).toBeNull();
  expect(bad({ t: 'seg', a: 5, b: 2 })).toBeNull();
  expect(bad({ t: 'hi', fp: 'x', s: { ...hiOf(start()), turns: 'x' } })).toBeNull();
  expect(bad({ t: 'hi', fp: 'x', s: { ...hiOf(start()), turn: 5 } })).toBeNull();
  expect(bad({ t: 'what' })).toBeNull();
  const L = (bad({ t: 'marks', L: [{ id: '1', turn: 0, g: 1, by: 'a', n: 0 }, { id: '2', turn: 0, g: 1, by: 'b', n: 0 }, { id: '3', turn: 0, g: 1, by: 'b', n: 0, t: 'x'.repeat(300) }] }) as { L: unknown[] }).L;
  expect(L).toHaveLength(1);
});

test('a hint goes to the one reciting, in the turn it was meant for', () => {
  const { at, wire } = two();
  expect(wire('b', { t: 'hint', turn: 0 }).hint).toBe(at.a.g);
  expect(wire('b', { t: 'hint', turn: 0, g: 103 }).hint).toBe(103);
  expect(wire('a', { t: 'hint', turn: 0 }).hint).toBeUndefined();
  expect(wire('a', { t: 'help', turn: 0 }).help).toBe(true);
  expect(wire('b', { t: 'hint', turn: 4 }).hint).toBeUndefined();
});

test('marks have a limit', () => {
  let s = start();
  for (let i = 0; i < MAX_MARKS; i++) s = toggle(s, 'b', { g: 100 + (i % 20), i }, id())!.s;
  expect(toggle(s, 'b', { g: 100, i: 199 }, id())).toBeNull();
  expect(toggle(s, 'b', { g: 100, i: 0 }, id())).not.toBeNull(); // taking one away is always possible
});

const sum = (s: Shared, me: Side = 'a') => summaryOf(s, me, { id: 's1', name: 'عمر', d: 1000, at: 5, sec: 600, why: 'left', me: true });
test('the summary: my turns as I reached them, theirs, and who marked what', () => {
  let s = move(start(), 110);
  s = toggle(s, 'b', { g: 105, i: 2 }, id())!.s;
  s = swap(s);
  s = write(s, 'a', 301, 'حسن', id())!.s;
  const r = sum(s);
  expect(turnsOf(s)).toHaveLength(2);
  expect(r.turns.map((t) => [t.w, t.a, t.b, t.b0])).toEqual([['me', 100, Math.min(120, pageSeg(pageNo(110))[1]), 120], ['him', 300, Math.min(305, pageSeg(pageNo(300))[1]), 305]]);
  expect(r.marks.map((m) => [m.by, m.g, m.t])).toEqual([['him', 105, undefined], ['me', 301, 'حسن']]);
  const c = saveChange(emptyState(), r, () => '');
  expect(c.events).toHaveLength(1);
  expect(c.events![0]).toMatchObject({ id: r.turns[0].id, kind: 'test', day: 1000, ks: [[100, r.turns[0].b]], dur: 300 });
  expect(saveChange(emptyState(), { ...r, turns: r.turns.map((t) => ({ ...t, no: true })) }, () => '').events).toEqual([]);
});
test('the longest session still fits a document', () => {
  let s = start();
  for (let i = 0; i < MAX_MARKS; i++) { s = { ...s, turn: i, turns: [] }; s = write(s, 'b', 100, 'ن'.repeat(200), id())!.s; s = write(s, 'a', 100, 'م'.repeat(200), id())!.s; }
  const r = sum(s);
  expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(32_000);
  expect(r.marks.filter((m) => m.by === 'me').length).toBeLessThan(r.marks.filter((m) => m.by === 'him').length);
});
test('accepting a mark adds a stumble; their words stand beside mine, once', () => {
  const c = acceptChange([{ id: '1', by: 'him', g: 5, i: 1 }, { id: '2', by: 'him', g: 5, i: 2 }, { id: '3', by: 'him', g: 6, t: 'راجعها' }, { id: '4', by: 'him', g: 7, t: 'قديم' }],
    (g) => (g === 6 ? { t: '', n: 'لي', d: 1 } : g === 7 ? { t: '', n: 'من رفيقي: قديم', d: 1 } : null), 9);
  expect(c.docs).toEqual([{ kind: 'stumble', key: '5', body: { d: 9 } }, { kind: 'note', key: '6', body: { t: '', n: 'لي · من رفيقي: راجعها', d: 9 } }]);
});
