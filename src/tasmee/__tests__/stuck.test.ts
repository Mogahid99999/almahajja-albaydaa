/** After the app has stopped him and said the word: he must be able to go on (a student's notes and reports 26 and 28, 2026-12-26). */
import { blame, Follower, startLive, step, tailOf, within, type LiveMode } from '../live';

const N = '  ءبتثجحخدذرزسشصضطظعغفقكلمنهويںaiuAIU';
const ids = (s: string) => [...s].map((c) => N.indexOf(c));
// ﴿فَصَبَّ عَلَيۡهِمۡ رَبُّكَ سَوۡطَ عَذَابٍ﴾
const FAJR = 'فaصaبa عaلaيهiم رaبuكa|رaبuك سaوطa|سaوط عaذAب'.split(' ').map((w) => ({ forms: w.split('|').map(ids), ayah: 0 }));
const MODE: LiveMode = { hold: true, again: true, count: true, lenient: 0 };

/** He stops before رَبُّكَ, the app says it `times` times, then he says `parts` (ms of silence, or sounds). */
function after(parts: (string | number)[], times = 1, words = FAJR) {
  const f = new Follower(words);
  const heard = words.slice(0, 2).flatMap((w) => w.forms[0]);
  const ms = heard.map((_, i) => i * 100);
  let live = startLive(words.length);
  let clock = 1500;
  const tried: number[] = [];
  const go = (now: number) => {
    const r = step(live, f.feed(heard.filter((_, i) => ms[i] <= now), { ms, floor: live.floor, next: live.next }), ms.filter((t) => t <= now), MODE, now);
    live = r.state;
    if (r.tried !== null) tried.push(r.tried);
  };
  go(clock);
  for (let i = 0; i < times; i++) live = blame(live, [2], clock, MODE);
  live = blame(live, [], (clock = 3000), MODE);
  let t = clock + 200;
  for (const p of parts) {
    if (typeof p === 'number') t += p;
    else for (const u of ids(p)) { heard.push(u); ms.push(t); t += 100; }
  }
  while (clock < t + 2500) go((clock += 300));
  return { live, tried };
}

it('only the end of the word was heard: he goes on, and it stays a mistake', () => {
  for (const said of ['كa', 'بuكa']) {
    const { live, tried } = after([said]);
    expect(live.words[2]).toBe(said === 'كa' ? 'missed' : 'shown');
    expect(live.next).toBe(3);
    // Either way it is counted as a mistake of the take.
    expect(live.slips.has(2)).toBe(true);
    expect(tried).toEqual([]);
  }
});

it('in pieces, with a breath in the middle: the app does not speak over him', () => {
  const { live, tried } = after(['رa', 700, 'بu', 600, 'كa']);
  expect(tried).toEqual([]);
  expect(live.next).toBe(3);
});

it('said once more after it was passed: no mistake at the word after it', () => {
  const { live, tried } = after(['كa', 1500, 'aكعلuكa', 1500, 'سaوطaعaذAب']);
  expect(tried).toEqual([]);
  expect(live.next).toBe(5);
});

it('another word is told, each time, and does not pass', () => {
  for (const times of [1, 2, 3]) {
    const { live, tried } = after(['نAسiي'], times);
    expect(live.words[2]).toBe('slip');
    expect(tried).toEqual([2]);
  }
});

it('he goes back a word and stops there: he is told, not left in silence', () => {
  const words = 'لaذIنa طaغaو حuسنu ءiلAهi'.split(' ').map((w) => ({ forms: [ids(w)], ayah: 0 }));
  const { live, tried } = after(['لaذIنaطaغaو'], 1, words);
  expect(live.words[2]).toBe('slip');
  expect(tried).toEqual([2]);
});

it('reading again from the beginning, however long, is no failed attempt', () => {
  const long = [...'لaذIنa طaغaو فiلبiلAدi فaءaكثaرU فIهa لفaسAدa'.split(' ').map((w) => ({ forms: [ids(w)], ayah: 0 })), ...FAJR];
  const f = new Follower(long);
  const before = long.slice(0, 8).flatMap((w) => w.forms[0]);
  const heard = before.slice();
  const ms = heard.map((_, i) => i * 80);
  let live = startLive(long.length);
  const go = (now: number) => {
    const n = ms.filter((t) => t <= now).length;
    const r = step(live, f.feed(heard.slice(0, n), { ms, floor: live.floor, next: live.next }), ms.slice(0, n), MODE, now);
    live = r.state;
    return r.tried;
  };
  go(6000);
  live = blame(blame(live, [8], 6000, MODE), [], 8000, MODE);
  [...before, ...ids('رaبuكaسaوطa')].forEach((u, i) => { heard.push(u); ms.push(8500 + i * 130); });
  const tried: (number | null)[] = [];
  for (let t = 8300; t < ms[ms.length - 1] + 1500; t += 300) tried.push(go(t));
  expect(tried.filter((k) => k !== null)).toEqual([]);
  expect(live.next).toBe(10);
});

it('tailOf and within', () => {
  const R = [ids('رaبuكa')];
  expect(tailOf(R, ids('كa'))).toBe(true);
  expect(tailOf(R, ids('رaب'))).toBe('part');
  expect(tailOf(R, ids('لaكa'))).toBe(false);
  expect(tailOf(R, ids('ك'))).toBe(false);
  const text = ids('فaصaبaعaلaيهiم');
  expect(within(text, ids('صaبaعaلaيهiم'))).toBe(true);
  // The words before it, then another word in its place.
  expect(within(text, ids('فaصaبaعaلaيهiمنAسiي'))).toBe(false);
  expect(within(text, ids('aم'))).toBe(false);
});
