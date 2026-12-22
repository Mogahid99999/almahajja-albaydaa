/** Reading MP3 files frame by frame: enough to join, cut and check recitations without re-encoding them. */
const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function header(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const ver = (b[i + 1] >> 3) & 3;
  const layer = (b[i + 1] >> 1) & 3;
  const br = (b[i + 2] >> 4) & 15;
  const sr = (b[i + 2] >> 2) & 3;
  if (ver === 1 || layer !== 1 || br === 0 || br === 15 || sr === 3) return null;
  const rate = SR[ver][sr];
  const kbps = (ver === 3 ? BR1 : BR2)[br];
  const spf = ver === 3 ? 1152 : 576;
  const mono = b[i + 3] >> 6 === 3;
  const crc = (b[i + 1] & 1) === 0;
  return { rate, kbps, spf, mono, size: Math.floor((spf / 8) * kbps * 1000 / rate) + ((b[i + 2] >> 1) & 1), side: (ver === 3 ? (mono ? 17 : 32) : mono ? 9 : 17) + (crc ? 2 : 0) };
}

/**
 * The sound frames of a file, without its tags. `info`: the encoder's first frame,
 * which is silent and says how much to leave out at both ends (`skip`, in samples);
 * players use it to pass from one ayah to the next with no gap. `junk`: bytes that
 * were neither.
 */
export function frames(b) {
  const out = [];
  let i = 0;
  let junk = 0;
  let info = null;
  while (i < b.length) {
    if (b.toString('latin1', i, i + 3) === 'ID3' && i + 10 <= b.length) {
      i += 10 + ((b[i + 6] << 21) | (b[i + 7] << 14) | (b[i + 8] << 7) | b[i + 9]);
      continue;
    }
    if (b.toString('latin1', i, i + 3) === 'TAG' && b.length - i <= 128) break;
    const h = header(b, i);
    // A true frame is followed by another one, or by the end (or a tag).
    const end = h ? i + h.size : 0;
    const good = h && end <= b.length && (end >= b.length - 4 || header(b, end) || /^(TAG|ID3|APE)/.test(b.toString('latin1', end, end + 3)));
    if (!good) {
      i++;
      junk++;
      continue;
    }
    const tag = b.toString('latin1', i + 4 + h.side, i + 8 + h.side);
    const first = out.length === 0;
    if (first && !info && (tag === 'Xing' || tag === 'Info')) {
      // Its flags say which numbers follow; the encoder's own part begins after them.
      const flags = b.readUInt32BE(i + 8 + h.side);
      const own = i + 12 + h.side + (flags & 1 ? 4 : 0) + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
      const v = own + 24 <= end ? b.readUIntBE(own + 21, 3) : 0;
      info = { at: i, size: h.size, skip: (v >> 12) + (v & 0xfff) };
    } else out.push({ at: i, ...h });
    i = end;
  }
  return { list: out, info, junk };
}
/** «44100/mono/64», or «vbr» in place of the rate when it varies. */
export function formatOf(list) {
  if (!list.length) return 'empty';
  const one = (f) => new Set(list.map(f));
  const [r, m, k] = [one((x) => x.rate), one((x) => x.mono), one((x) => x.kbps)];
  return `${r.size > 1 ? 'mixed' : [...r][0]}/${m.size > 1 ? 'mixed' : [...m][0] ? 'mono' : 'stereo'}/${k.size > 1 ? 'vbr' : [...k][0]}`;
}
export const join = (b, list) => Buffer.concat(list.map((f) => b.subarray(f.at, f.at + f.size)));
export const msOf = (list) => Math.round(list.reduce((t, f) => t + (f.spf / f.rate) * 1000, 0));
