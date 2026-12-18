// Exact row counts of a restore against the dump it came from.
//   node verify-counts.mjs sql   <data.sql>               → prints one SQL query (pipe to psql -At -F '\t')
//   node verify-counts.mjs check <data.sql> <counts.tsv>   → compares, exit 1 on any mismatch
// Tables filtered out by filter-data.mjs (storage.*, auth.schema_migrations) are skipped.
import fs from 'node:fs';
import readline from 'node:readline';

const [mode, dataFile, countsFile] = process.argv.slice(2);
const SKIP = [/^storage\./, /^auth\.schema_migrations$/];
const dump = new Map();
let cur = null;
const rl = readline.createInterface({ input: fs.createReadStream(dataFile), crlfDelay: Infinity });
for await (const line of rl) {
  if (cur === null) {
    const m = line.match(/^COPY ("?[\w]+"?)\.("?[\w]+"?) /);
    if (m) { cur = `${m[1].replace(/"/g, '')}.${m[2].replace(/"/g, '')}`; dump.set(cur, 0); }
  } else if (line === '\\.') cur = null;
  else dump.set(cur, dump.get(cur) + 1);
}
const tables = [...dump.keys()].filter((t) => !SKIP.some((r) => r.test(t)));
const q = (t) => t.split('.').map((p) => `"${p}"`).join('.');

if (mode === 'sql') {
  console.log(tables.map((t) => `select '${t}', count(*) from ${q(t)}`).join(' union all ') + ';');
} else if (mode === 'check') {
  const live = new Map(fs.readFileSync(countsFile, 'utf8').trim().split(/\r?\n/).map((l) => { const [t, n] = l.split('\t'); return [t, Number(n)]; }));
  const bad = tables.filter((t) => live.get(t) !== dump.get(t));
  for (const t of bad) console.log(`MISMATCH ${t}: dump ${dump.get(t)} restored ${live.get(t)}`);
  const users = live.get('auth.users'), rt = live.get('auth.refresh_tokens'), pr = live.get('public.profiles');
  console.log(`${tables.length} tables, ${bad.length} mismatches | users ${users} · refresh tokens ${rt} · profiles ${pr}`);
  process.exit(bad.length ? 1 : 0);
} else {
  console.error('usage: verify-counts.mjs sql|check <data.sql> [counts.tsv]'); process.exit(2);
}
