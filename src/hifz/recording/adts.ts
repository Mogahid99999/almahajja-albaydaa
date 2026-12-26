/**
 * A take is recorded as ADTS (see useTake: readable to the last moment if the app is killed).
 * ADTS has no index, so a player cannot be moved to a place in it: it plays from its beginning.
 * It is, though, a plain chain of frames, each saying its own length — so the seconds wanted are
 * cut out of it as bytes and played as a recording of their own. Pure.
 */
const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const SAMPLES = 1024;

/** The bytes of `b` that hold seconds [from, from + len); null when `b` is not ADTS or has nothing there. */
export function adtsCut(b: Uint8Array, from: number, len: number): Uint8Array | null {
  let i = 0;
  let t = 0;
  let a = -1;
  while (i + 7 <= b.length) {
    // Twelve bits of sync, layer 0.
    if (b[i] !== 0xff || (b[i + 1] & 0xf6) !== 0xf0) break;
    const rate = RATES[(b[i + 2] >> 2) & 15];
    const size = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5);
    if (!rate || size < 7 || i + size > b.length) break;
    if (a < 0 && t >= from) a = i;
    if (a >= 0 && t >= from + len) return b.subarray(a, i);
    t += SAMPLES / rate;
    i += size;
  }
  return a < 0 || a === i ? null : b.subarray(a, i);
}
