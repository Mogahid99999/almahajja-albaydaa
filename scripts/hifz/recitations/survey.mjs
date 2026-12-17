/** What the source files of a reciter are: missing ayat, formats, damage. node survey.mjs <dir of mp3 files> */
import fs from 'node:fs';
import path from 'node:path';

import { formatOf, frames } from './mp3.mjs';

const dir = path.resolve(process.argv[2]);
const by = new Map();
const files = fs.readdirSync(dir).filter((f) => /^\d{6}\.mp3$/.test(f));
let junk = 0;
for (const f of files) {
  const x = frames(fs.readFileSync(path.join(dir, f)));
  const k = formatOf(x.list);
  by.set(k, [...(by.get(k) ?? []), f]);
  if (x.junk > 4) junk++;
}
const ayat = files.filter((f) => !f.endsWith('000.mp3') && Number(f.slice(0, 3)) > 0).length;
console.log({ files: files.length, ayat, basmala: files.filter((f) => /^\d{3}000/.test(f) && f !== '000000.mp3').length, junk });
for (const [k, L] of [...by].sort((a, b) => b[1].length - a[1].length)) console.log(k, L.length, L.slice(0, 8).join(' '));
