/** Cutting seconds out of an ADTS take: the player cannot be moved inside one, so the place is cut out. */
import { adtsCut } from '../adts';

/** `n` frames at 44.1 kHz, each `size` bytes, its payload filled with its own number. */
function take(n: number, size = 40): Uint8Array {
  const b = new Uint8Array(n * size);
  for (let k = 0; k < n; k++) {
    const i = k * size;
    b.set([0xff, 0xf1, 0x50, 0x40 | ((size >> 11) & 3), (size >> 3) & 0xff, ((size & 7) << 5) | 0x1f, 0xfc], i);
    b.fill(k & 0xff, i + 7, i + size);
  }
  return b;
}
const FRAME = 1024 / 44100;

test('the cut begins at the frame of the second asked for and lasts as long as asked', () => {
  const b = take(200);
  const c = adtsCut(b, 1, 2)!;
  const first = Math.ceil(1 / FRAME);
  expect(c[7]).toBe(first);
  expect(c.length / 40).toBe(Math.ceil(3 / FRAME) - first);
  // It is itself a chain of whole frames.
  expect([c[0], c[1] & 0xf6]).toEqual([0xff, 0xf0]);
});

test('asked for more than is left, it gives what is left; past the end, nothing', () => {
  const b = take(100);
  expect(adtsCut(b, 2, 60)!.length / 40).toBe(100 - Math.ceil(2 / FRAME));
  expect(adtsCut(b, 60, 4)).toBeNull();
});

test('what is not ADTS is not cut', () => {
  expect(adtsCut(new Uint8Array([0, 0, 0, 32, 0x66, 0x74, 0x79, 0x70, 1, 2, 3, 4]), 0, 4)).toBeNull();
});

test('a take cut short in its last frame (the app was killed) is cut up to its last whole frame', () => {
  const b = take(50).subarray(0, 50 * 40 - 9);
  expect(adtsCut(b, 0, 60)!.length).toBe(49 * 40);
});
