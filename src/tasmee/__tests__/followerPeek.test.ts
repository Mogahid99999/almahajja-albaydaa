import { Follower } from '../live';

/** A long passage of words that sound nothing alike: word k is [40+k, 200+k, 400+k]. */
const words = Array.from({ length: 200 }, (_, k) => ({ ayah: k / 10 | 0, forms: [[1000 + k, 2000 + k, 3000 + k]] }));
const say = (k: number) => words[k].forms[0];

/**
 * A student may have many words opened for him one after another (whole ayat, or by the app's voice).
 * The place he is expected at then goes far beyond the last word he said himself.
 * Reported from a tester's phone (2026-12-25): «A negative value cannot be an index», and the
 * listening followed nothing any more.
 */
it.each([5, 20, 30, 40, 50, 60, 90, 150])('still follows him after %i words were opened for him', (next) => {
  const f = new Follower(words);
  const heard = [...say(0), ...say(1)];
  const ms = heard.map((_, i) => 100 * (i + 1));
  f.feed(heard, { ms, floor: 0, next: 0 });
  // Words up to `next` are opened at 1000 ms, and he reads on from there.
  for (let k = next; k < next + 3; k++) {
    for (const u of say(k)) {
      heard.push(u);
      ms.push(2000 + 100 * ms.length);
    }
    const r = f.feed(heard, { ms, floor: 1000, next });
    expect(r.marks[k]).toBe('ok');
    expect(r.current).toBe(k + 1);
  }
});
