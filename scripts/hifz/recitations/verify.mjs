/**
 * Checks a built reciter against its own index, and finds ayat whose length is
 * out of keeping with the other reciters (a cut, wrong or doubled file).
 *   node scripts/hifz/recitations/verify.mjs <workDir> [--ffmpeg <exe>]
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { frames, msOf } from './mp3.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const layout = JSON.parse(fs.readFileSync(path.join(here, '../../../src/mushaf/data/layout.json'), 'utf8'));
const work = process.argv[2];
const ff = process.argv.includes('--ffmpeg') ? process.argv[process.argv.indexOf('--ffmpeg') + 1] : null;
const cat = JSON.parse(fs.readFileSync(path.join(work, 'out/catalog.json'), 'utf8'));
const suraAt = (g) => layout.S.findLastIndex(([first]) => first <= g);
const label = (g) => `${suraAt(g) + 1}:${g - layout.S[suraAt(g)][0] + 1}`;
let bad = 0;
const fail = (t) => { bad++; console.log('  ✗', t); };
const times = {};
for (const r of cat.reciters) {
  const dir = path.join(work, 'out', r.id, r.version);
  const x = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  times[r.id] = x.ms;
  if (x.len.length !== 6236 || x.ms.length !== 6236 || x.pages.length !== 604 || Object.keys(x.bas).length !== 112) fail(`${r.id}: counts`);
  for (let p = 0; p < 604; p++) {
    const file = path.join(dir, `p${String(p + 1).padStart(3, '0')}.mp3`);
    const b = fs.readFileSync(file);
    if (b.length !== x.pages[p][0] || crypto.createHash('md5').update(b).digest('hex') !== x.pages[p][1]) fail(`${r.id} p${p + 1}: md5`);
    let at = 0;
    for (let g = layout.P[p]; g < (p < 603 ? layout.P[p + 1] : 6236); g++) {
      const s = suraAt(g) + 1;
      if (layout.S[s - 1][0] === g && x.bas[s]) at += x.bas[s][0];
      // Cut exactly as the app cuts it: whole frames, nothing over.
      const cut = frames(b.subarray(at, at + x.len[g]));
      const ms = cut.list.length ? msOf(cut.list) - Math.round(((cut.info?.skip ?? 0) / cut.list[0].rate) * 1000) : 0;
      if (cut.junk || !cut.info?.skip || Math.abs(ms - x.ms[g]) > 1) fail(`${r.id} ${label(g)}: cut`);
      at += x.len[g];
    }
    if (at !== b.length) fail(`${r.id} p${p + 1}: ${b.length - at} bytes over`);
    if (ff) {
      const e = spawnSync(ff, ['-v', 'error', '-f', 'mp3', '-i', file, '-f', 'null', '-'], { encoding: 'utf8' }).stderr.trim();
      if (e) fail(`${r.id} p${p + 1}: ${e.split('\n')[0]}`);
    }
  }
  console.log(r.id, 'checked');
}
const median = (L) => [...L].sort((a, b) => a - b)[L.length >> 1];
const ids = Object.keys(times);
if (ids.length > 2) {
  // Each ayah against what the others take for it, at the reciter's own pace.
  const ratio = Object.fromEntries(ids.map((id) => [id, times[id].map((t, g) => t / median(ids.map((o) => times[o][g])))]));
  for (const id of ids) {
    const usual = median(ratio[id]);
    const odd = ratio[id].map((q, g) => [g, q / usual]).filter(([g, q]) => (q < 0.55 || q > 1.9) && times[id][g] > 0).sort((a, b) => a[1] - b[1]);
    console.log(`${id}: ${odd.length} ayat to listen to:`, odd.map(([g, q]) => `${label(g)} ×${q.toFixed(2)} (${(times[id][g] / 1000).toFixed(1)}s)`).join(', '));
  }
}
console.log(bad ? `${bad} faults` : 'no faults');
process.exit(bad ? 1 : 0);
