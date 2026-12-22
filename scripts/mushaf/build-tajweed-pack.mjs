/**
 * Build the downloadable coloured (tajweed) pack:
 *
 *   node scripts/mushaf/build-tajweed-pack.mjs <workDir>
 *
 * The words are drawn by the King Fahd Complex's own coloured page fonts (QCF V4,
 * unmodified; colours in COLR v0 layers). Those fonts follow a later print than
 * ours: 25 of its pages begin elsewhere and 565 break their lines elsewhere. So
 * that a page learnt by heart stays the same page, every word is put on the line
 * it has in OUR mushaf, and a line wider than the page is shrunk whole. A word
 * whose glyph lives in a neighbour page's font is written «120:glyphs».
 *
 * Checked, or nothing is written: the plain glyphs of the same words, line by
 * line, equal the published Madinah pack's (<workDir>/madinah-glyphs.json, taken
 * from <MADINAH> below) and the ayah ends equal src/mushaf/data/layout.json;
 * every glyph exists in its font; every font is COLR v0.
 *
 * Writes <workDir>/pack/{current.json, <version>/…}, the tree served at
 * <base>/tajweed/ (README.md). Downloads are cached, so a re-run resumes.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const VERSION = 'tajweed-v4-1';
const N = 604;
const FONT = (p) => `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/ttf/p${p}.ttf`;
const API = (p) =>
  `https://api.quran.com/api/v4/verses/by_page/${p}?words=true&mushaf=19&word_fields=code_v1,code_v2,v1_page,v2_page,line_v1,line_v2,line_number,text_qpc_hafs&per_page=300`;
const MADINAH = 'https://files.almahajja.app/mushaf/madinah-1405-v1/glyphs.json.gz';
/** As in MushafPage.tsx: the no-break space's width, and how many stand on each side of a coloured word. */
const NBSP_EM = 450 / 2048;
const ROOM = 5;
const FX = { width: 340, font: 19, gap: 2 };

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const work = process.argv[2];
const fail = (m) => {
  console.error('FAIL:', m);
  process.exit(1);
};
if (!work) fail('usage: build-tajweed-pack.mjs <workDir>');
const pad = (p) => String(p).padStart(3, '0');
for (const d of ['fonts', 'api']) fs.mkdirSync(path.join(work, d), { recursive: true });

async function fetchRetry(url) {
  for (let t = 0; t < 5; t++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) throw new Error(String(r.status));
      return Buffer.from(await r.arrayBuffer());
    } catch {
      await new Promise((r) => setTimeout(r, 1500 * (t + 1)));
    }
  }
  return fail('download ' + url);
}
const cached = async (name, url, unpack = (b) => b) => {
  const f = path.join(work, name);
  if (!fs.existsSync(f) || fs.statSync(f).size < 500) fs.writeFileSync(f, unpack(await fetchRetry(url)));
  return f;
};
let next = 1;
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (next <= N) {
      const p = next++;
      await cached(`api/${p}.json`, API(p));
      await cached(`fonts/p${p}.ttf`, FONT(p));
    }
  }),
);
const madinah = JSON.parse(fs.readFileSync(await cached('madinah-glyphs.json', MADINAH, zlib.gunzipSync), 'utf8'));

/** Word widths from one font (cmap format 4 + hmtx), in em. */
function font(p) {
  const b = fs.readFileSync(path.join(work, 'fonts', `p${p}.ttf`));
  const T = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) T[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  if (!T.COLR || !T.CPAL || b.readUInt16BE(T.COLR) !== 0) fail(`page ${p}: not a COLR v0 font`);
  const upm = b.readUInt16BE(T.head + 18);
  const nH = b.readUInt16BE(T.hhea + 34);
  const gid = new Map();
  for (let i = 0; i < b.readUInt16BE(T.cmap + 2); i++) {
    const s = T.cmap + b.readUInt32BE(T.cmap + 8 + i * 8);
    if (b.readUInt16BE(s) !== 4) continue;
    const x2 = b.readUInt16BE(s + 6);
    for (let k = 0; k < x2; k += 2) {
      const end = b.readUInt16BE(s + 14 + k);
      const start = b.readUInt16BE(s + 16 + x2 + k);
      const delta = b.readUInt16BE(s + 16 + 2 * x2 + k);
      const at = s + 16 + 3 * x2 + k;
      const ro = b.readUInt16BE(at);
      for (let c = start; c <= end && c < 0xffff; c++) {
        const g = ro ? b.readUInt16BE(at + ro + 2 * (c - start)) : c;
        if (g || !ro) gid.set(c, (g + delta) & 0xffff);
      }
    }
  }
  const layers = new Map();
  for (let i = 0; i < b.readUInt16BE(T.COLR + 2); i++) {
    const r = T.COLR + b.readUInt32BE(T.COLR + 4) + 6 * i;
    const first = T.COLR + b.readUInt32BE(T.COLR + 8) + 4 * b.readUInt16BE(r + 2);
    layers.set(b.readUInt16BE(r), Array.from({ length: b.readUInt16BE(r + 4) }, (_, k) => b.readUInt16BE(first + 4 * k)));
  }
  const long = b.readUInt16BE(T.head + 50) === 1;
  const loca = (g) => T.glyf + (long ? b.readUInt32BE(T.loca + 4 * g) : 2 * b.readUInt16BE(T.loca + 2 * g));
  /** [width, the farthest ink outside that width on either side] */
  return (word) => {
    let w = 0;
    let out = 0;
    for (const ch of word) {
      const g = gid.get(ch.codePointAt(0));
      if (!g) fail(`page ${p}: no glyph for U+${ch.codePointAt(0).toString(16)}`);
      const adv = b.readUInt16BE(T.hmtx + 4 * Math.min(g, nH - 1)) / upm;
      for (const q of layers.get(g) ?? [g]) {
        if (loca(q) === loca(q + 1)) continue;
        out = Math.max(out, -b.readInt16BE(loca(q) + 2) / upm, b.readInt16BE(loca(q) + 6) / upm - adv);
      }
      w += adv;
    }
    return [w, out];
  };
}
const fonts = Array.from({ length: N }, (_, i) => font(i + 1));

// ---------- every word on its line in our mushaf ----------
const blank = () => Array.from({ length: N }, () => Array.from({ length: 15 }, () => []));
const plain = blank();
const ours = blank();
const ends = Array.from({ length: N }, () => Array(15).fill(0));
const seen = new Set();
let borrowed = 0;
for (let p = 1; p <= N; p++) {
  const d = JSON.parse(fs.readFileSync(path.join(work, 'api', `${p}.json`), 'utf8'));
  if (d.pagination.next_page) fail(`page ${p}: the reply was cut`);
  for (const v of d.verses)
    for (const w of v.words) {
      const id = `${v.verse_key}:${w.position}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const pi = w.v1_page - 1;
      const li = w.line_v1 - 1;
      plain[pi][li].push(w.code_v1);
      ours[pi][li].push([w.v2_page, w.code_v2]);
      if (w.v2_page !== w.v1_page) borrowed++;
      if (w.char_type_name === 'end') ends[pi][li]++;
    }
}
const layout = JSON.parse(fs.readFileSync(path.join(root, 'src/mushaf/data/layout.json'), 'utf8'));
const shrink = {};
/** Words whose ink goes past the usual room (the line over a sajda, mostly): «page.line.place» → spaces each side. */
const room = {};
const pages = ours.map((lines, pi) => {
  const model = layout.L[pi].split('|');
  return lines.map((ws, li) => {
    const at = `page ${pi + 1} line ${li + 1}`;
    if (plain[pi][li].join(' ') !== madinah.pages[pi][li]) fail(`${at}: other words than the Madinah pack`);
    if ((model[li] ? model[li].split(' ').filter((t) => t[0] === '#').length : 0) !== ends[pi][li]) fail(`${at}: ayah ends`);
    if (!ws.length) return '';
    const free = FX.width - FX.gap * (ws.length - 1);
    const wide = ws.reduce((a, [f, c]) => a + fonts[f - 1](c)[0], 0) * FX.font;
    if (wide > free) shrink[`${pi + 1}.${li + 1}`] = Math.floor((free / wide) * 1000) / 1000;
    ws.forEach(([f, c], i) => {
      const need = Math.ceil(fonts[f - 1](c)[1] / NBSP_EM + 0.3);
      if (need > ROOM) room[`${pi + 1}.${li + 1}.${i}`] = need;
    });
    return ws.map(([f, c]) => (f === pi + 1 ? c : `${f}:${c}`)).join(' ');
  });
});

// ---------- pack ----------
const dir = path.join(work, 'pack', VERSION);
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const files = [];
const put = (name, raw) => {
  const gz = zlib.gzipSync(raw, { level: 9 });
  fs.writeFileSync(path.join(dir, name + '.gz'), gz);
  files.push({ name, path: name + '.gz', size: gz.length, raw: raw.length, md5: crypto.createHash('md5').update(raw).digest('hex') });
};
put('glyphs.json', Buffer.from(JSON.stringify({ v: 1, fx: FX, shrink, room, pages }), 'utf8'));
for (let p = 1; p <= N; p++) put(`p${pad(p)}.ttf`, fs.readFileSync(path.join(work, 'fonts', `p${p}.ttf`)));
const sum = (k) => files.reduce((a, f) => a + f[k], 0);
fs.writeFileSync(
  path.join(dir, 'manifest.json'),
  JSON.stringify({ version: VERSION, createdAt: new Date().toISOString(), totalSize: sum('size'), totalRaw: sum('raw'), files }),
);
fs.writeFileSync(path.join(work, 'pack', 'current.json'), JSON.stringify({ version: VERSION }));
const r = Object.values(shrink);
console.log(JSON.stringify({ words: seen.size, borrowed, files: files.length, totalSize: sum('size'), totalRaw: sum('raw'), wide: Object.keys(room).length, shrunk: r.length, below90: r.filter((x) => x < 0.9).length, least: Math.min(...r) }));
