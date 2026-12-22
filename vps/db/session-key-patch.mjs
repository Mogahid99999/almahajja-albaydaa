// Pin the app's stored-session key to the hosted project's name, so moving the API to
// our own domain does not sign anyone out.
// supabase-js names the AsyncStorage/localStorage entry sb-<first label of the URL host>-auth-token.
// With https://<ref>.supabase.co that is sb-<ref>-auth-token; with https://api.almahajja.app it
// would become sb-api-auth-token, and every phone would look signed out after the switch.
//   node vps/db/session-key-patch.mjs <path/to/src/lib/supabase.ts> <ref>
// Idempotent; exits 1 if the expected lines are not there (release code differs → check by hand).
import fs from 'node:fs';

const [file, ref] = process.argv.slice(2);
if (!file || !/^[a-z0-9]{20}$/.test(ref ?? '')) { console.error('usage: session-key-patch.mjs <supabase.ts> <20-char ref>'); process.exit(2); }
const key = `sb-${ref}-auth-token`;
let s = fs.readFileSync(file, 'utf8');
if (s.includes(`storageKey: '${key}'`)) { console.log('already pinned:', file); process.exit(0); }
const a = '      persistSession: true,\n';
const b = "export const AUTH_STORAGE_KEY = `sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`;";
const eol = s.includes('\r\n') ? '\r\n' : '\n';
const A = a.replace('\n', eol);
if (!s.includes(A) || !s.includes(b)) { console.error('expected lines not found in', file); process.exit(1); }
s = s.replace(A, `${A}      // Pinned: the session key must not follow the API host (vps/db/session-key-patch.mjs).${eol}      storageKey: '${key}',${eol}`);
s = s.replace(b, `export const AUTH_STORAGE_KEY = '${key}'; // pinned, see storageKey above`);
fs.writeFileSync(file, s);
console.log('pinned', file);
