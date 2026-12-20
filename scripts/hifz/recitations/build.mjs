/**
 * Builds the recitations the app downloads, from everyayah's file-per-ayah zips.
 *
 *   node scripts/hifz/recitations/build.mjs <workDir> --ffmpeg <exe> [id …]
 *
 * <workDir>/src/<folder>/mp3/SSSAAA.mp3   the unpacked source (its own checksums are verified)
 * <workDir>/out/<id>/<version>/p001.mp3 … p604.mp3, index.json
 * <workDir>/out/catalog.json              the reciters the app offers (README.md)
 *
 * Nothing is re-encoded here: each ayah keeps the source's own sound frames, and the
 * encoder's first frame by which players leave out the silence an MP3 file has at
 * both ends. A source without that frame is cut again first (resplit.mjs). A page file is
 * its ayat one after another, with the reciter's basmala before the first ayah
 * of a sura. index.json gives each ayah's bytes and milliseconds, so the app cuts
 * one ayah exactly, and (join) the ayat recited with no pause before the next.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatOf, frames, join, msOf } from './mp3.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const layout = JSON.parse(fs.readFileSync(path.join(here, '../../../src/mushaf/data/layout.json'), 'utf8'));
const engine = JSON.parse(fs.readFileSync(path.join(here, '../../../src/hifz/data/engine.json'), 'utf8'));
const conf = JSON.parse(fs.readFileSync(path.join(here, 'reciters.json'), 'utf8'));
const args = process.argv.slice(2);
const f = args.indexOf('--ffmpeg');
const ff = f < 0 ? null : args.splice(f, 2)[1];
const [work, ...only] = args;
if (!work) throw new Error('usage: build.mjs <workDir> [id …]');
const AYAT = 6236;
const PAGES = layout.P;
const SURAS = layout.S;
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
const name3 = (n) => String(n).padStart(3, '0');
/** 0-based ayah → [sura, number]. */
const where = [];
SURAS.forEach(([first, count], s) => {
  for (let n = 1; n <= count; n++) where[first + n - 1] = [s + 1, n];
});
if (where.length !== AYAT || PAGES.length !== 604) throw new Error('layout');

for (const r of conf.reciters) {
  if (only.length && !only.includes(r.id)) continue;
  const src = path.join(work, 'src', r.folder, r.resplit ? 'cut' : 'mp3');
  const out = path.join(work, 'out', r.id, r.version);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const sums = new Map(
    (r.resplit ? '' : fs.readFileSync(path.join(src, '000_checksum.md5'), 'utf8')).split(/\r?\n/).map((l) => /^([0-9a-f]{32}) .*?(\d{6}\.mp3)$/.exec(l)).filter(Boolean).map((m) => [m[2], m[1]]),
  );
  const problems = [];
  const formats = new Map();
  const again = [];
  const read = (file) => {
    let b = fs.readFileSync(path.join(src, file));
    if (sums.has(file) && sums.get(file) !== md5(b)) problems.push(`${file}: differs from the source's own checksum`);
    let { list, info, junk } = frames(b);
    if (!info?.skip && ff) {
      // A few odd files in a source that says it for the rest: this one alone is encoded again, like the others.
      const r2 = spawnSync(ff, ['-v', 'error', '-f', 'mp3', '-i', '-', '-af', 'atrim=start_sample=1105', '-c:a', 'libmp3lame', '-b:a', `${r.kbps}k`, '-ar', String(r.rate), '-ac', '2', '-map_metadata', '-1', '-id3v2_version', '0', '-f', 'mp3', path.join(out, 'one.tmp')], { input: b });
      if (r2.status === 0) {
        b = fs.readFileSync(path.join(out, 'one.tmp'));
        ({ list, info, junk } = frames(b));
        again.push(file);
      }
      fs.rmSync(path.join(out, 'one.tmp'), { force: true });
    }
    const f = formatOf(list);
    formats.set(f, (formats.get(f) ?? 0) + 1);
    if (!list.length || f.includes('mixed')) problems.push(`${file}: ${f}`);
    // Less than a frame: the source was cut between two ayat in the middle of one (26 ms).
    if (junk > 1000) problems.push(`${file}: ${junk} unknown bytes`);
    if (!info?.skip) problems.push(`${file}: says nothing of its silent ends`);
    return { bytes: join(b, info ? [info, ...list] : list), ms: msOf(list) - Math.round(((info?.skip ?? 0) / list[0].rate) * 1000) };
  };
  const len = [];
  const ms = [];
  const bas = {};
  const pages = [];
  for (let p = 0; p < 604; p++) {
    const parts = [];
    const end = p < 603 ? PAGES[p + 1] : AYAT;
    for (let g = PAGES[p]; g < end; g++) {
      const [s, n] = where[g];
      if (n === 1 && s !== 1 && s !== 9) {
        // Some reciters have no file for it: al-Fatihah's first ayah is the same words, by the same reciter.
        const own = `${name3(s)}000.mp3`;
        const x = read(fs.existsSync(path.join(src, own)) ? own : '001001.mp3');
        bas[s] = [x.bytes.length, x.ms];
        parts.push(x.bytes);
      }
      const x = read(`${name3(s)}${name3(n)}.mp3`);
      len.push(x.bytes.length);
      ms.push(x.ms);
      parts.push(x.bytes);
    }
    const b = Buffer.concat(parts);
    fs.writeFileSync(path.join(out, `p${name3(p + 1)}.mp3`), b);
    pages.push([b.length, md5(b)]);
  }
  // <src folder>/joins.json {sura: [n, …]}: ayah n has no pause before n + 1 (the cutter's sd_joins.py), so the app
  // never begins or leaves listening between them.
  const jf = path.join(work, 'src', r.folder, 'joins.json');
  const joins = fs.existsSync(jf)
    ? Object.entries(JSON.parse(fs.readFileSync(jf, 'utf8'))).flatMap(([s, L]) => L.filter((n) => n >= 1 && n < SURAS[s - 1][1]).map((n) => SURAS[s - 1][0] + n - 1)).sort((x, y) => x - y)
    : [];
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ v: 1, id: r.id, version: r.version, textSha: engine.textSha, len, ms, bas, pages, ...(joins.length ? { join: joins } : {}) }));
  console.log(r.id, { ayat: len.length, joined: joins.length, hours: (ms.reduce((a, b) => a + b, 0) / 3.6e6).toFixed(1), MB: Math.round(pages.reduce((a, [n]) => a + n, 0) / 1e6), formats: Object.fromEntries(formats), checked: sums.size, again: again.join(' ') });
  for (const x of problems.slice(0, 15)) console.log('  !', x);
  if (problems.length > 15) console.log(`  … ${problems.length}`);
}

const ready = conf.reciters.flatMap((r) => {
  const f = path.join(work, 'out', r.id, r.version, 'index.json');
  if (!fs.existsSync(f)) return [];
  const raw = fs.readFileSync(f);
  return [{
    id: r.id, name: r.name, riwaya: r.riwaya ?? 'حفص عن عاصم', source: r.source ?? 'EveryAyah.com', version: r.version, enabled: r.enabled ?? true,
    kbps: r.kbps, bytes: JSON.parse(raw).pages.reduce((a, [n]) => a + n, 0), index: { bytes: raw.length, md5: md5(raw) },
  }];
});
fs.writeFileSync(path.join(work, 'out', 'catalog.json'), JSON.stringify({ v: 1, default: conf.default, reciters: ready }, null, 1));
console.log('catalog:', ready.map((r) => r.id).join(' '));
