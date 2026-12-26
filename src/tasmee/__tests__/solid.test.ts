/**
 * «Heard as itself»: while reciting, a word counts as read only when enough of its own
 * consonants were heard and at most one that is not its own. The owner's takes of as-Saffat
 * (2026-12-25): «فالمدبرات أمرا» had been taken for «فالتاليات ذكرا».
 */
import { follow } from '../follow';
import { blame, Follower, startLive, step, type LiveMode, type LiveState } from '../live';

// ids as the model has them: ء2 ب3 ت4 ج6 د9 ذ10 ر11 ز12 ف21 ك23 ل24 م25 ي29 · a31 i32 u33 aa34
const W = (...forms: number[][]) => ({ forms });
const ZAJRAA = [12, 31, 6, 11, 34];
const TALIYAT = [21, 31, 4, 34, 24, 32, 29, 34, 4, 32];
const DHIKRAA = [10, 32, 23, 11, 34];
const words = [W(ZAJRAA), W(TALIYAT), W(DHIKRAA)];

describe('a word heard as itself', () => {
  it('read whole, or with a sound not heard: it counts', () => {
    expect(follow(words, [...ZAJRAA, ...TALIYAT]).solid.slice(0, 2)).toEqual([true, true]);
    // The last vowel and one consonant not heard.
    expect(follow(words, [...ZAJRAA, 21, 31, 4, 34, 24, 32, 34, 4, ...DHIKRAA]).solid[1]).toBe(true);
  });

  it('a word of the same measure does not count («فالمدبرات» for «فالتاليات»)', () => {
    const MUDABBIRAT = [21, 31, 24, 25, 33, 9, 31, 3, 32, 11, 34, 4, 32];
    const r = follow(words, [...ZAJRAA, ...MUDABBIRAT]);
    expect(r.solid[1]).toBe(false);
  });

  // The testers' takes of 2026-12-25: these were read well and stopped at.
  it('a short word with one consonant not heard counts («هم بمؤمنين», «إلى»)', () => {
    const HUM = [27, 33, 25];
    const ILAA = [2, 32, 24, 34];
    const ws = [W(ZAJRAA), W(HUM), W(ILAA), W(DHIKRAA)];
    const r = follow(ws, [...ZAJRAA, 27, 33, 32, 24, 34, ...DHIKRAA]);
    expect(r.solid.slice(1, 3)).toEqual([true, true]);
  });

  it('the tail of another word does not count («…ـرا» for «ذكرا»)', () => {
    const r = follow(words, [...ZAJRAA, ...TALIYAT, 32, 11, 34]);
    expect(r.solid[2]).toBe(false);
  });
});

/**
 * The owner's takes of al-Falaq (2026-12-25): «وَمِن» comes three times; said again after a
 * stop it was tied to the «وَمِن» said earlier, and was asked for again and again.
 */
describe('a word that comes more than once, said again after a stop', () => {
  const WAMIN = [28, 31, 25, 32, 26];
  const SHARRI = [14, 31, 11, 32];
  const MAA = [25, 34];
  const KHALAQ = [8, 31, 24, 31, 22];
  const GHASIQ = [20, 34, 13, 32, 22];
  const ws = [WAMIN, SHARRI, MAA, KHALAQ, WAMIN, SHARRI, GHASIQ].map((f) => ({ forms: [f], ayah: 0 }));
  const HOLD: LiveMode = { hold: true, again: true, count: true };

  it('is taken from what he says now', () => {
    const f = new Follower(ws);
    let live: LiveState = startLive(ws.length);
    let heard: number[] = [];
    let ms: number[] = [];
    const say = (u: number[], at: number) => {
      u.forEach((x, i) => { heard.push(x); ms.push(at + i * 80); });
      const now = ms[ms.length - 1] + 400;
      for (let n = 0; n < 2; n++) live = step(live, f.feed(heard, { ms, floor: live.floor, next: live.next }), ms, HOLD, now).state;
    };
    say([...WAMIN, ...SHARRI, ...MAA, ...KHALAQ], 0);
    expect(live.next).toBe(4);
    // He leaves «ومن شر» out; the app stops him, then says «ومن» itself.
    say(GHASIQ, 3000);
    expect(live.stuck).toBe(4);
    live = blame(live, [4], 5000, HOLD);
    heard.push(...WAMIN);
    ms.push(5100, 5180, 5260, 5340, 5420);
    live = blame(live, [], 6000, HOLD);
    // He repeats it once.
    say(WAMIN, 6500);
    expect(live.words[4]).not.toBe('slip');
    expect(live.next).toBe(5);
  });
});
