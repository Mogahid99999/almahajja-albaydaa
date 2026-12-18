// Run one SQL statement on the HOSTED Supabase prod DB through the Management API.
//   node vps/db/hosted-sql.mjs "<sql>"        → prints the rows as JSON
// Reads SUPABASE_ACCESS_TOKEN and the project ref (SUPABASE_URL, else EXPO_PUBLIC_SUPABASE_URL,
// as long as it is a *.supabase.co URL) from the repo's .env. Prints no secrets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const env = Object.fromEntries(fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)
  .filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
const ref = [env.SUPABASE_URL, env.EXPO_PUBLIC_SUPABASE_URL].map((u) => (u ?? '').match(/^https:\/\/([a-z0-9]{20})\.supabase\.co/)?.[1]).find(Boolean);
if (!ref) { console.error('no *.supabase.co URL in .env (SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL)'); process.exit(2); }
if (!env.SUPABASE_ACCESS_TOKEN) { console.error('SUPABASE_ACCESS_TOKEN missing in .env'); process.exit(2); }
const query = process.argv[2];
if (!query) { console.error('usage: hosted-sql.mjs "<sql>"'); process.exit(2); }
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`,
    'Content-Type': 'application/json',
    // the endpoint sits behind Cloudflare, which refuses non-browser user agents (1010)
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  },
  body: JSON.stringify({ query }),
});
const t = await r.text();
if (!r.ok) { console.error(`HTTP ${r.status}: ${t.slice(0, 400)}`); process.exit(1); }
console.log(t);
