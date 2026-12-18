// Drop COPY blocks a self-hosted stack must not load from a hosted dump:
//  - storage.*  : we run no Storage service (files live on R2)
//  - auth.schema_migrations : our GoTrue already recorded its own migrations
// Usage: node filter-data.mjs <in data.sql> <out.sql>
import fs from 'node:fs';
import readline from 'node:readline';
const SKIP = [/^COPY "storage"\./, /^COPY "auth"\."schema_migrations"/];
const out = fs.createWriteStream(process.argv[3]);
let skipping = false, dropped = [];
for await (const l of readline.createInterface({ input: fs.createReadStream(process.argv[2]) })) {
  if (!skipping && l.startsWith('COPY ') && SKIP.some((r) => r.test(l))) { skipping = true; dropped.push(l.split(' ')[1]); continue; }
  if (skipping) { if (l === '\\.') skipping = false; continue; }
  out.write(l + '\n');
}
out.end(() => console.log('dropped:', dropped.join(' ') || 'none'));
