/**
 * For a source that was one recording per sura cut at MP3 frames (ad-Dosari's):
 * an ayah played alone begins with a frame that leans on the one before it, so
 * the sound breaks between two ayat. The sura is joined again, decoded once, cut
 * at the same places, and each ayah is encoded by itself with the frame that says
 * where it truly begins and ends.
 *   node scripts/hifz/recitations/resplit.mjs <src folder> <ffmpeg> [--mono] [--kbps 64] [--gain 4]    mp3/ → cut/
 * --mono: one channel (a source whose two are the same) · --kbps: of the files made · --gain: decibels, for a
 * recording lower than the other reciters. The decoded sura is kept in a file, not in memory (al-Baqarah: hours).
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { frames } from './mp3.mjs';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i < 0 ? null : Number(args.splice(i, 2)[1]); };
const [outKbps, gain] = [opt('--kbps'), opt('--gain')];
const one = args.includes('--mono');
const [dir, ff] = args.filter((a) => a !== '--mono');
const pcmFile = path.join(dir, 'sura.pcm');
const from = path.join(dir, 'mp3');
const to = path.join(dir, 'cut');
fs.mkdirSync(to, { recursive: true });
/** A decoder gives each frame's sound this many samples late. */
const LATE = 529;
const all = fs.readdirSync(from).filter((f) => /^\d{6}\.mp3$/.test(f) && Number(f.slice(0, 3)) > 0).sort();
/** A file without its tags: the halves of a frame cut between two files meet again. */
const bare = (b) => {
  let i = 0;
  if (b.toString('latin1', 0, 3) === 'ID3') i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
  const end = b.toString('latin1', b.length - 128, b.length - 125) === 'TAG' ? b.length - 128 : b.length;
  return b.subarray(i, end);
};
const encode = (pcm, file, rate, ch, kbps) => new Promise((done, fail) => {
  const p = spawn(ff, ['-v', 'error', '-y', '-f', 's16le', '-ar', rate, '-ac', ch, '-i', '-', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-map_metadata', '-1', '-id3v2_version', '0', '-write_id3v1', '0', file].map(String));
  let e = '';
  p.stderr.on('data', (x) => (e += x));
  p.on('close', (c) => (c || e ? fail(new Error(`${file}: ${e}`)) : done()));
  p.stdin.end(pcm);
});
let lost = 0;
for (let s = 1; s <= 114; s++) {
  const files = all.filter((f) => Number(f.slice(0, 3)) === s);
  const parts = files.map((f) => bare(fs.readFileSync(path.join(from, f))));
  const whole = Buffer.concat(parts);
  const { list, junk } = frames(whole);
  if (junk) console.log(`${s}: ${junk} bytes that are no frame`);
  const { rate, mono, kbps, spf } = list[0];
  const ch = mono || one ? 1 : 2;
  // Only the sound frames, so that places are counted in them alone.
  const r = spawnSync(ff, ['-v', 'error', '-y', '-f', 'mp3', '-i', '-', ...(gain ? ['-af', `volume=${gain}dB,alimiter=limit=0.94:level=false`] : []), '-f', 's16le', '-ar', String(rate), '-ac', String(ch), pcmFile], { input: Buffer.concat(list.map((f) => whole.subarray(f.at, f.at + f.size))), maxBuffer: 4e9 });
  const samples = fs.statSync(pcmFile).size / (2 * ch);
  const fd = fs.openSync(pcmFile, 'r');
  const sound = (a, z) => { const b = Buffer.alloc((z - a) * 2 * ch); fs.readSync(fd, b, 0, b.length, a * 2 * ch); return b; };
  if (Math.abs(samples - list.length * spf) > 2 * spf) { lost++; console.log(`${s}: ${samples} samples for ${list.length * spf}. ${String(r.stderr).slice(0, 120)}`); }
  const cuts = [0];
  let byte = 0;
  for (const p of parts) {
    byte += p.length;
    let k = list.findIndex((f) => f.at + f.size / 2 >= byte);
    if (k < 0) k = list.length;
    cuts.push(Math.min(samples, k * spf + LATE));
  }
  cuts[cuts.length - 1] = samples;
  const jobs = files.map((f, i) => () => encode(sound(cuts[i], cuts[i + 1]), path.join(to, f), rate, ch, outKbps ?? kbps));
  await Promise.all(Array.from({ length: os.cpus().length }, async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
  fs.closeSync(fd);
  if (s % 20 === 0) console.log(s);
}
fs.rmSync(pcmFile, { force: true });
console.log('done', fs.readdirSync(to).length, 'files;', lost, 'suras with lost sound');
