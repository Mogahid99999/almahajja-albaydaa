/** Following a take as it is recited: what the student sees, the stop on a slip, and long passages. */
import { follow, type FollowResult, type WordMark } from '../follow';
import { Follower, peek, startLive, step } from '../live';

/** A result of the follower with these marks; the rest is not looked at by `step`. */
const res = (marks: WordMark[], current: number): FollowResult => ({ current, marks, diffs: [], form: [], extra: 0, edits: [], span: [], extraAt: [] });
const marks = (n: number, read: number, over: Record<number, WordMark> = {}): WordMark[] =>
  Array.from({ length: n }, (_, k) => over[k] ?? (k < read ? 'ok' : k === read ? 'current' : 'pending'));

it('shows a word once read and never hides it again when the student goes back', () => {
  let s = step(startLive(8), res(marks(8, 5), 5)).state;
  expect(s.words.slice(0, 6)).toEqual(['shown', 'shown', 'shown', 'shown', 'shown', 'hidden']);
  expect(s.next).toBe(5);
  // He goes back and reads words 2–4 again: the follower is now at word 4 again.
  s = step(s, res(marks(8, 4, { 4: 'current', 5: 'pending' }), 4)).state;
  expect(s.words.slice(0, 5)).toEqual(['shown', 'shown', 'shown', 'shown', 'shown']);
  expect(s.next).toBe(5);
  expect(s.slips.size).toBe(0);
});

it('believes a slip once it is seen twice in a row, and buzzes once per slipped word', () => {
  const skipped = res(marks(8, 5, { 3: 'skipped' }), 5);
  const a = step(startLive(8), skipped);
  expect(a.buzz).toBeNull();
  const b = step(a.state, skipped);
  expect(b.buzz).toBe(3);
  expect(b.state.stuck).toBe(3);
  expect(b.state.next).toBe(3);
  const c = step(b.state, skipped);
  expect(c.buzz).toBeNull();
  expect(c.state.stuck).toBe(3);
});

it('a mark that was a slip for one result only stops nobody', () => {
  const a = step(startLive(8), res(marks(8, 5, { 3: 'wrong' }), 5));
  const b = step(a.state, res(marks(8, 5), 5));
  expect(b.buzz).toBeNull();
  expect(b.state.stuck).toBeNull();
  expect(b.state.slips.size).toBe(0);
  expect(b.state.words[3]).toBe('shown');
});

it('a correct re-read clears the stop but keeps the word red', () => {
  const skipped = res(marks(8, 5, { 3: 'skipped' }), 5);
  let s = step(step(startLive(8), skipped).state, skipped).state;
  s = step(s, res(marks(8, 5), 5)).state;
  expect(s.stuck).toBeNull();
  expect(s.words[3]).toBe('shown');
  expect(s.slips.has(3)).toBe(true);
  expect(s.next).toBe(5);
});

it('several words left out at once: one buzz, and the stop is at the first', () => {
  const out = res(marks(9, 7, { 3: 'skipped', 4: 'skipped' }), 7);
  const b = step(step(startLive(9), out).state, out);
  expect(b.buzz).toBe(3);
  expect(b.state.stuck).toBe(3);
  expect([...b.state.slips]).toEqual([3, 4]);
});

it('a reveal without a slip counts as a memorization mistake', () => {
  const s = peek(step(startLive(8), res(marks(8, 6), 6)).state, [6]);
  expect(s.words[6]).toBe('peeked');
  expect(s.slips.has(6)).toBe(true);
  expect(s.next).toBe(7);
});

it('revealing the word he is stopped at lets him go on', () => {
  const skipped = res(marks(8, 5, { 3: 'skipped' }), 5);
  const stuck = step(step(startLive(8), skipped).state, skipped).state;
  const s = peek(stuck, [3]);
  expect(s.stuck).toBeNull();
  expect(s.next).toBe(5);
});

describe('a long passage', () => {
  // 60 ayat of 5 words; each word is three sounds of its own.
  const words = Array.from({ length: 300 }, (_, k) => ({ forms: [[100 + k * 3, 101 + k * 3, 102 + k * 3]], ayah: Math.floor(k / 5) }));
  const heardOf = (ks: number[]) => ks.flatMap((k) => words[k].forms[0]);
  const upTo = (n: number) => Array.from({ length: n }, (_, k) => k);

  it('settles what is behind the student and still answers for the whole passage', () => {
    const f = new Follower(words, { behindMax: 30, behindKeep: 15, ahead: 20 });
    let r = f.feed([]);
    for (let n = 10; n <= 300; n += 10) r = f.feed(heardOf(upTo(n)));
    const all = follow(words, heardOf(upTo(300)));
    expect(r.current).toBe(300);
    expect(r.marks).toEqual(all.marks);
    expect(r.span).toEqual(all.span);
    expect(r.form).toEqual(all.form);
    expect(r.extra).toBe(0);
  });

  it('keeps a word left out early as left out after the view has moved on', () => {
    const f = new Follower(words, { behindMax: 30, behindKeep: 15, ahead: 20 });
    const said = upTo(300).filter((k) => k !== 7);
    let r = f.feed([]);
    for (let n = 10; n <= said.length; n += 10) r = f.feed(heardOf(said.slice(0, n)));
    r = f.feed(heardOf(said));
    expect(r.marks[7]).toBe('skipped');
    expect(r.marks.filter((m) => m === 'ok')).toHaveLength(299);
  });

  it('going back a few ayat is followed', () => {
    const f = new Follower(words, { behindMax: 30, behindKeep: 15, ahead: 20 });
    const said = [...upTo(100), ...upTo(100).slice(90), ...Array.from({ length: 20 }, (_, k) => 100 + k)];
    let r = f.feed([]);
    for (let n = 10; n <= said.length; n += 10) r = f.feed(heardOf(said.slice(0, n)));
    expect(r.current).toBe(120);
    expect(r.marks.slice(0, 120).every((m) => m === 'ok')).toBe(true);
  });
});
