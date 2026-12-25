/** Following a take as it is recited: what the student sees, the stop on a slip, and long passages. */
import { follow } from '../follow';
import { blame, EASY, Follower, near, peek, startLive, step, type LiveMode, type LiveState } from '../live';

// 12 words of three sounds of their own, in ayat of four; a sound is heard every 100 ms.
const W = Array.from({ length: 12 }, (_, k) => ({ forms: [[100 + k * 3, 101 + k * 3, 102 + k * 3]], ayah: Math.floor(k / 4) }));
const sounds = (ks: number[]) => ks.flatMap((k) => W[k].forms[0]);
const seq = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const HOLD: LiveMode = { hold: true, again: false };
/** What the student sees after these words were said, one result per word said (so a slip is seen twice). */
function say(mode: LiveMode, ks: number[], s: LiveState = startLive(W.length), before: number[] = []): { s: LiveState; buzz: number[]; said: number[] } {
  const buzz: number[] = [];
  const said = before.slice();
  for (const k of ks) {
    said.push(k);
    const h = sounds(said);
    const r = step(s, follow(W, h), h.map((_, i) => i * 100), mode);
    s = r.state;
    if (r.buzz !== null) buzz.push(r.buzz);
  }
  return { s, buzz, said };
}
const now = (said: number[]) => said.length * 300;
const shown = (s: LiveState) => s.words.flatMap((w, k) => (w === 'shown' ? [k] : []));
const slipped = (s: LiveState) => s.words.flatMap((w, k) => (w === 'slip' ? [k] : []));

describe('by default: he reads on, and what he left out stays marked', () => {
  it('shows each word as it is read and never hides it again when the student goes back', () => {
    const a = say(EASY, seq(0, 4));
    expect(shown(a.s)).toEqual(seq(0, 4));
    expect(a.s.next).toBe(5);
    const b = say(EASY, [2, 3, 4, 5], a.s, a.said);
    expect(shown(b.s)).toEqual(seq(0, 5));
    expect(b.s.slips.size).toBe(0);
    expect([...a.buzz, ...b.buzz]).toEqual([]);
  });

  it('a word left out is marked after two results, with one vibration, and what follows still appears', () => {
    const a = say(EASY, [0, 1, 2, 4]);
    expect(a.buzz).toEqual([]);
    const b = say(EASY, [5, 6], a.s, a.said);
    expect(b.buzz).toEqual([3]);
    expect(slipped(b.s)).toEqual([3]);
    expect(shown(b.s)).toEqual([0, 1, 2, 4, 5, 6]);
    expect(b.s.stuck).toBe(3);
  });

  it('an ayah left out: all of it marked, one vibration, and the ayah after it appears as it is read', () => {
    const a = say(EASY, [0, 1, 2, 3, 8, 9, 10]);
    expect(a.buzz).toEqual([4]);
    expect(slipped(a.s)).toEqual([4, 5, 6, 7]);
    expect(shown(a.s)).toEqual([0, 1, 2, 3, 8, 9, 10]);
    const b = say(EASY, [4, 5, 6, 7], a.s, a.said);
    expect(slipped(b.s)).toEqual([]);
    expect(b.s.stuck).toBeNull();
    expect([...b.s.slips]).toEqual([4, 5, 6, 7]);
  });

  it('a mark that was a slip for one result only stops nobody', () => {
    const h = sounds([0, 1, 2, 4]);
    const a = step(startLive(W.length), follow(W, h), h.map((_, i) => i * 100));
    const h2 = sounds([0, 1, 2, 3]);
    const b = step(a.state, follow(W, h2), h2.map((_, i) => i * 100));
    expect(b.buzz).toBeNull();
    expect(b.state.slips.size).toBe(0);
    expect(shown(b.state)).toEqual([0, 1, 2, 3, 4]);
  });

  it('a reveal counts as a memorization mistake', () => {
    const a = say(EASY, seq(0, 5));
    const s = peek(a.s, [6], now(a.said));
    expect(s.words[6]).toBe('peeked');
    expect(s.slips.has(6)).toBe(true);
    expect(s.next).toBe(7);
  });
});

describe('with «لا يظهر ما بعدها»: words appear strictly in order', () => {
  it('a word left out: one vibration, and nothing after it appears', () => {
    const a = say(HOLD, [0, 1, 2, 4]);
    expect(a.buzz).toEqual([]);
    expect(shown(a.s)).toEqual([0, 1, 2]);
    const b = say(HOLD, [5, 6], a.s, a.said);
    expect(b.buzz).toEqual([3]);
    expect(b.s.stuck).toBe(3);
    expect(b.s.next).toBe(3);
    expect(shown(b.s)).toEqual([0, 1, 2]);
  });

  it('what he said after the word he left does not count: he reads on from it', () => {
    // He reads ayah 0, leaves out ayah 1 (words 4–7) and reads ayah 2.
    const a = say(HOLD, [0, 1, 2, 3, 8, 9, 10]);
    expect(a.buzz).toEqual([4]);
    expect(shown(a.s)).toEqual([0, 1, 2, 3]);
    // He goes back and reads the ayah he left: no second stop on the way…
    const b = say(HOLD, [4, 5, 6, 7], a.s, a.said);
    expect(b.buzz).toEqual([]);
    // …and the ayah after it is still hidden, though he said it before: it is the word expected now.
    expect(shown(b.s)).toEqual(seq(0, 7));
    expect(b.s.next).toBe(8);
    expect(b.s.stuck).toBeNull();
    const c = say(HOLD, [8, 9, 10], b.s, b.said);
    expect(c.buzz).toEqual([]);
    expect(shown(c.s)).toEqual(seq(0, 10));
    expect([...c.s.slips]).toEqual([4]);
  });

  it('going on past words he must read again stops him there', () => {
    const a = say(HOLD, [0, 1, 2, 4, 5]);
    expect(a.buzz).toEqual([3]);
    // He says the word he left, then goes on from where he was instead of from after it.
    const b = say(HOLD, [3, 6, 7], a.s, a.said);
    expect(b.buzz).toEqual([4]);
    expect(shown(b.s)).toEqual([0, 1, 2, 3]);
  });

  it('revealing the first word of an ayah he left out does not stop him at its second word', () => {
    const a = say(HOLD, [0, 1, 2, 3, 8, 9, 10]);
    const s = peek(a.s, [4], now(a.said), HOLD);
    expect(s.stuck).toBeNull();
    expect(s.next).toBe(5);
    // The same sounds again (he has not spoken yet): the old jump is no proof any more.
    const h = sounds(a.said);
    const ms = h.map((_, i) => i * 100);
    const quiet = step(step(s, follow(W, h), ms, HOLD).state, follow(W, h), ms, HOLD);
    expect(quiet.buzz).toBeNull();
    expect(quiet.state.stuck).toBeNull();
    const b = say(HOLD, [5, 6, 7], s, a.said);
    expect(b.buzz).toEqual([]);
    expect(b.s.next).toBe(8);
  });
});

describe('the vibration', () => {
  const AGAIN: LiveMode = { hold: true, again: true };
  it('once per stop unless he chose otherwise', () => {
    const a = say(HOLD, [0, 1, 2, 4, 5, 6, 7, 8, 9, 10]);
    expect(a.buzz).toEqual([3]);
  });
  /** Utterances with a two-second pause between them; the follower answers after every word, and once more in the quiet after each. */
  function talk(mode: LiveMode, utterances: number[][]): { s: LiveState; buzz: number[]; tried: number[]; quiet: boolean[] } {
    let s = startLive(W.length);
    const ids: number[] = [];
    const ms: number[] = [];
    const out = { s, buzz: [] as number[], tried: [] as number[], quiet: [] as boolean[] };
    let t = 0;
    const answer = (now: number, quiet: boolean) => {
      const r = step(s, follow(W, ids), ms, mode, now);
      s = r.state;
      if (r.buzz !== null) out.buzz.push(r.buzz);
      if (r.tried !== null) {
        out.tried.push(r.tried);
        out.quiet.push(quiet);
      }
    };
    for (const u of utterances) {
      for (const k of u) {
        for (const id of W[k].forms[0]) {
          ids.push(id);
          ms.push(t);
          t += 100;
        }
        answer(t + 400, false);
      }
      answer(t + 1500, true);
      t += 2000;
    }
    out.s = s;
    return out;
  }

  it('one mistake is one vibration, however long he went on saying it', () => {
    const a = talk(AGAIN, [[0, 1, 2, 4, 5, 6, 7, 8, 9]]);
    expect(a.buzz).toEqual([3]);
  });

  it('«مع كل محاولة خاطئة»: once more after each new attempt that did not read the word, when he has stopped', () => {
    const a = talk(AGAIN, [[0, 1, 2, 4, 5], [4, 5], [6, 7]]);
    expect(a.buzz).toEqual([3, 3, 3]);
    // The first is at the mistake itself; the others come in the quiet after the attempt.
    expect(a.quiet).toEqual([false, true, true]);
  });

  it('he reads it: no more vibration, and it appears', () => {
    const a = talk(AGAIN, [[0, 1, 2, 4, 5], [3, 4]]);
    expect(a.buzz).toEqual([3]);
    expect(shown(a.s)).toEqual(seq(0, 4));
  });

  it('attempts are counted for the voice even when the phone vibrates once', () => {
    const a = talk({ hold: true, again: false, count: true }, [[0, 1, 2, 4, 5], [4, 5], [6, 7]]);
    expect(a.buzz).toEqual([3]);
    expect(a.tried).toEqual([3, 3, 3]);
  });
});

describe('what the app said aloud and still asks for', () => {
  it('stays hidden and marked, counts as a mistake, and what was heard of it is set aside', () => {
    const a = say(HOLD, [0, 1, 2]);
    let s = blame(a.s, [3], now(a.said), HOLD);
    expect(s.words[3]).toBe('slip');
    expect(s.stuck).toBe(3);
    expect([...s.slips]).toEqual([3]);
    // The app's own voice is heard by the microphone; when it has ended, what was heard until then is set aside.
    const h = sounds([...a.said, 3]);
    const ms = h.map((_, i) => i * 100);
    s = blame(s, [], 2000, HOLD);
    expect(step(s, follow(W, h), ms, HOLD).state.words[3]).toBe('slip');
    // Then he reads it himself.
    const h2 = [...h, ...sounds([3])];
    expect(step(s, follow(W, h2), [...ms, 3000, 3100, 3200], HOLD).state.words[3]).toBe('shown');
  });
});

describe('after the app has said a word, he answers it as he would a teacher', () => {
  /** Three words read, then the app says word 3 and its voice is heard by the microphone until 2000. */
  const prompted = () => {
    const a = say(HOLD, [0, 1, 2]);
    const h = sounds([...a.said, 3]);
    const ms = h.map((_, i) => i * 100);
    const s = blame(blame(a.s, [3], now(a.said), HOLD), [], 2000, HOLD);
    return { s, h, ms };
  };

  it('going on from the word after it passes the word, which stays red', () => {
    const { s, h, ms } = prompted();
    const h2 = [...h, ...sounds([4])];
    const r = step(s, follow(W, h2), [...ms, 3000, 3100, 3200], HOLD).state;
    expect(r.words[3]).toBe('missed');
    expect(r.words[4]).toBe('shown');
    expect(r.next).toBe(5);
    expect(r.slips.has(3)).toBe(true);
  });

  it('a rough repeat (its first sound not heard) passes it too', () => {
    const { s, h, ms } = prompted();
    const h2 = [...h, ...sounds([3]).slice(1)];
    const r = step(s, follow(W, h2), [...ms, 3000, 3100], HOLD).state;
    expect(r.words[3]).not.toBe('slip');
    expect(r.next).toBe(4);
  });

  it('that same rough repeat is not taken as a mistake at the word after it', () => {
    const { s, h, ms } = prompted();
    const h2 = [...h, ...sounds([3]).slice(1)];
    let r = step(s, follow(W, h2), [...ms, 3000, 3100], HOLD);
    for (let i = 0; i < 3; i++) {
      r = step(r.state, follow(W, h2), [...ms, 3000, 3100], HOLD, 4000 + i * 500);
      expect(r.buzz).toBeNull();
    }
    expect(r.state.words[4]).toBe('hidden');
  });

  it('another word said in its place does not pass it', () => {
    const { s, h, ms } = prompted();
    const h2 = [...h, ...sounds([7])];
    const r = step(s, follow(W, h2), [...ms, 3000, 3100, 3200], HOLD).state;
    expect(r.words[3]).toBe('slip');
    expect(r.stuck).toBe(3);
  });

  it('a word the app did not say is still asked for in full', () => {
    const a = say(HOLD, [0, 1, 2, 4, 4]);
    expect(a.s.stuck).toBe(3);
    expect(a.s.words[4]).toBe('hidden');
  });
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

describe('with the left-out word shown in red', () => {
  const RED: LiveMode = { hold: false, again: true, reveal: true };
  const missed = (s: LiveState) => s.words.flatMap((w, k) => (w === 'missed' ? [k] : []));

  it('a word left out appears in red at once, with one vibration, and he is stopped at nothing', () => {
    const a = say(RED, [0, 1, 2, 4, 5, 6, 7, 8]);
    expect(a.buzz).toEqual([3]);
    expect(missed(a.s)).toEqual([3]);
    expect(shown(a.s)).toEqual([0, 1, 2, 4, 5, 6, 7, 8]);
    expect(a.s.stuck).toBeNull();
    expect(a.s.next).toBe(9);
    expect([...a.s.slips]).toEqual([3]);
  });

  it('an ayah left out is red, all of it, and stays a mistake of the take when he goes back to it', () => {
    const a = say(RED, [0, 1, 2, 3, 8, 9, 10]);
    expect(missed(a.s)).toEqual([4, 5, 6, 7]);
    const b = say(RED, [4, 5, 6, 7], a.s, a.said);
    expect(missed(b.s)).toEqual([4, 5, 6, 7]);
    expect([...b.s.slips]).toEqual([4, 5, 6, 7]);
    expect([...a.buzz, ...b.buzz]).toEqual([4]);
  });

  it('holding back comes first: the word stays hidden there', () => {
    const a = say({ hold: true, again: false, reveal: true }, [0, 1, 2, 4, 5]);
    expect(missed(a.s)).toEqual([]);
    expect(slipped(a.s)).toEqual([3]);
  });
});

/** Honor X7c, 2026-12-25: «وَٱدۡعُواْ» said by the app, repeated five times, its last sound never heard. */
describe('a repeat whose end was not heard', () => {
  // و28 د9 ع19 ش14 ه27 · a31 u33 aa34 uu36
  const WADUU = [28, 31, 9, 19, 36];
  const ws = [[14, 34], WADUU, [14, 33, 27, 31]].map((f) => ({ forms: [f], ayah: 0 }));
  const after = (said: number[], quietFor: number) => {
    const f = new Follower(ws);
    const heard = [14, 34];
    const ms = [0, 80];
    let live = startLive(ws.length);
    const go = (now: number) => {
      const r = step(live, f.feed(heard, { ms, floor: live.floor, next: live.next }), ms, HOLD, now);
      live = r.state;
      return r.buzz;
    };
    go(500);
    live = blame(blame(live, [1], 1000, HOLD), [], 3000, HOLD);
    said.forEach((u, i) => { heard.push(u); ms.push(3500 + i * 100); });
    const end = ms[ms.length - 1];
    go(end + 100);
    const early = live.words[1];
    const buzz = [go(end + quietFor), go(end + quietFor + 500)];
    return { live, early, buzz };
  };

  it('is taken once he is quiet, and stays red', () => {
    const { live, early, buzz } = after([31, 9, 19], 1000);
    expect(early).toBe('slip');
    expect(live.words[1]).toBe('missed');
    expect(live.next).toBe(2);
    expect(buzz).toEqual([null, null]);
  });

  it('its first two sounds alone, or another word, are not that word', () => {
    expect(after([28, 31], 1000).live.words[1]).toBe('slip');
    expect(after([24, 34, 30, 32, 25], 1000).live.words[1]).toBe('slip');
  });

  it('near: a long stretch of speech is not one word', () => {
    expect(near([WADUU], [31, 9, 19])).toBe(true);
    expect(near([WADUU], [14, 33, 27, 31, 9, 34, 31, 9, 19, 33, 25, 31])).toBe(false);
    expect(near([WADUU], [])).toBe(false);
  });
});
