#!/usr/bin/env node
// Make the privileges (GRANT/REVOKE) on the self-hosted DB equal to the hosted prod's.
// Why: a dump restore creates objects under the server's default privileges (anon/authenticated/service_role
// get EXECUTE and table rights), and the dump's own "REVOKE ... FROM PUBLIC" does not take those back.
// Usage: node vps/db/acl-sync.mjs diff            summary of what differs
//        node vps/db/acl-sync.mjs sql > fix.sql   the statements that make the new DB equal to hosted
// Reads hosted through the Management API (works while it is read-only) and the new DB over SSH. Changes nothing.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';

const SSH_KEY = `${homedir()}/.ssh/lims_vps_ed25519`;
const ROLES = ['anon', 'authenticated', 'service_role', 'PUBLIC'];
const Q = `
select k, o, coalesce(a,'') a from (
  select 'f' k, n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' o, p.proacl::text a
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname not in ('pg_catalog','information_schema','pg_toast') and p.prokind in ('f','p')
  union all
  select case c.relkind when 'S' then 's' else 'r' end, n.nspname||'.'||c.relname, c.relacl::text
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
   where n.nspname not in ('pg_catalog','information_schema','pg_toast') and c.relkind in ('r','v','m','S','p','f')
  union all
  select 'n', n.nspname, n.nspacl::text from pg_namespace n where n.nspname not in ('pg_catalog','information_schema','pg_toast')
  union all
  select 'c', n.nspname||'.'||c.relname||'.'||at.attname, at.attacl::text
    from pg_attribute at join pg_class c on c.oid=at.attrelid join pg_namespace n on n.oid=c.relnamespace
   where at.attacl is not null and at.attnum>0 and not at.attisdropped and n.nspname not in ('pg_catalog','information_schema','pg_toast')
) t order by 1,2`;

const sh = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

function hosted() {
  const out = sh('node', ['vps/db/hosted-sql.mjs', Q]);
  return JSON.parse(out);
}
function fresh() {
  const sql = `select coalesce(json_agg(t),'[]') from (${Q}) t`;
  const out = sh('ssh', ['-i', SSH_KEY, '-o', 'BatchMode=yes', 'root@161.97.135.4',
    'cd /opt/almahajja-db/stack && docker compose -p almdb exec -T db psql -U supabase_admin -d postgres -At'], sql);
  return JSON.parse(out.trim());
}

// "anon=X/postgres" → { anon: 'X' } (the grantor is not part of the comparison; PUBLIC is the empty name)
function parse(a) {
  const m = {};
  if (!a) return m;
  for (const e of a.replace(/^\{|\}$/g, '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    const mm = e.replace(/"/g, '').match(/^([^=]*)=([^/]*)/);
    if (mm) m[mm[1] || 'PUBLIC'] = mm[2];
  }
  return m;
}
const key = (r) => `${r.k}|${r.o}`;
const norm = (a) => JSON.stringify(Object.entries(parse(a)).filter(([g]) => ROLES.includes(g)).sort());

const H = new Map(hosted().map((r) => [key(r), r]));
const N = new Map(fresh().map((r) => [key(r), r]));
const diffs = [];
for (const [k, h] of H) {
  const n = N.get(k);
  if (!n) continue; // object missing on the new DB: not an ACL matter
  if (norm(h.a) !== norm(n.a)) diffs.push({ k: h.k, o: h.o, want: parse(h.a), have: parse(n.a), hostedNull: !h.a });
}
const mode = process.argv[2] || 'diff';
if (mode === 'diff') {
  const by = {};
  for (const d of diffs) { const s = `${d.k}:${d.o.split('.')[0]}`; by[s] = (by[s] || 0) + 1; }
  console.log(`objects on hosted: ${H.size}, on new: ${N.size}, with different privileges: ${diffs.length}`);
  console.log(by);
  process.exit(0);
}

// SQL: for each differing object revoke all from the three roles + PUBLIC, then grant what hosted has to them.
const kind = { f: 'FUNCTION', r: 'TABLE', s: 'SEQUENCE', n: 'SCHEMA' };
const q = (o) => o.split('.').map((x) => `"${x.replace(/"/g, '""')}"`).join('.');
const PRIV = { r: 'SELECT', a: 'INSERT', w: 'UPDATE', d: 'DELETE', D: 'TRUNCATE', x: 'REFERENCES', t: 'TRIGGER', X: 'EXECUTE', U: 'USAGE', C: 'CREATE', m: 'MAINTAIN', c: 'CONNECT', T: 'TEMPORARY' };
const out = ['begin;'];
for (const d of diffs.filter((x) => x.o.startsWith('public.'))) {
  let target;
  if (d.k === 'f') { const i = d.o.indexOf('('); target = `FUNCTION ${q(d.o.slice(0, i))}${d.o.slice(i)}`; }
  else if (d.k === 'n') target = `SCHEMA ${q(d.o)}`;
  else if (d.k === 'c') continue;
  else target = `${d.k === 's' ? 'SEQUENCE' : 'TABLE'} ${q(d.o)}`;
  out.push(`revoke all on ${target} from anon, authenticated, service_role, public;`);
  if (d.hostedNull && d.k === 'f') { out.push(`grant execute on ${target} to public;`); continue; } // no ACL = the default: PUBLIC may execute
  for (const g of ['anon', 'authenticated', 'service_role', 'PUBLIC']) {
    const p = d.want[g];
    if (!p) continue;
    const list = [...p.replace(/\*/g, '')].map((c) => PRIV[c]).filter(Boolean);
    if (list.length) out.push(`grant ${list.join(', ')} on ${target} to ${g === 'PUBLIC' ? 'public' : g};`);
  }
}
// column privileges: report only
const cols = diffs.filter((d) => d.k === 'c').length;
if (cols) out.push(`-- ${cols} column-level ACL differences not generated (review by hand)`);
out.push('commit;');
console.log(out.join('\n'));
