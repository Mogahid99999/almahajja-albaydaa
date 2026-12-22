// Cut-over OTA updates: for every store version on phones, the SAME code that is live today
// (the live update's commit, or the store build's tag) with only two changes:
//   EXPO_PUBLIC_SUPABASE_URL = https://api.almahajja.app, and the session key pinned
//   (session-key-patch.mjs) so nobody is signed out.
//   node vps/db/cutover-ota.mjs prep       worktrees + npm ci + patch + a local export test (safe, any time)
//   node vps/db/cutover-ota.mjs publish    upload the updates (NOT live yet)
//   node vps/db/cutover-ota.mjs activate   make them live (cut-over)
//   node vps/db/cutover-ota.mjs rollback   put back what was live before
// Worktrees: ../ota-cutover-<version>/ beside the repo. State: ../db-backups/cutover-ota.json.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = path.dirname(ROOT);
const RUNTIMES = (process.env.OTA_RUNTIMES ?? '1.1.8,1.1.9,1.1.10').split(',');
const PLATFORMS = ['android', 'ios'];
const NEW_URL = process.env.NEW_API_URL ?? 'https://api.almahajja.app';
const KEY = process.env.OTA_PRIVATE_KEY ?? path.join(APP, 'ota-keys', 'private-key.pem');
const STATE = path.join(APP, 'db-backups', 'cutover-ota.json');
const win = process.platform === 'win32';
const sh = (cmd, args, cwd = ROOT) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: win && cmd === 'npm' });
const node = (args, cwd = ROOT) => sh(process.execPath, args, cwd);
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const save = () => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(state, null, 2)); };
const envText = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
const oldUrl = envText.match(/^EXPO_PUBLIC_SUPABASE_URL=(.*)$/m)?.[1].trim().replace(/^"|"$/g, '');
const ref = [envText.match(/^SUPABASE_URL=(.*)$/m)?.[1], oldUrl].map((u) => (u ?? '').match(/https:\/\/([a-z0-9]{20})\.supabase\.co/)?.[1]).find(Boolean);
if (!ref) throw new Error('no hosted *.supabase.co URL in .env');
const hostedUrl = `https://${ref}.supabase.co`;

function live(rt) {
  const out = node(['scripts/ota/activate.mjs', '--status', '--runtime', rt]);
  const res = {};
  for (const p of PLATFORMS) {
    const id = out.match(new RegExp(`^${p} ${rt.replace(/\./g, '\\.')}: live=.*"id":"([^"]+)"`, 'm'))?.[1] ?? null;
    const commit = id ? out.match(new RegExp(`${id}\\s+\\S+\\s+commit (\\w+)`))?.[1] : null;
    res[p] = { id, commit };
  }
  return res;
}

const cmd = process.argv[2];
if (cmd === 'prep') {
  for (const rt of RUNTIMES) {
    const l = live(rt);
    const commits = [...new Set(PLATFORMS.map((p) => l[p].commit ?? `store-${rt}`))];
    if (commits.length > 1) throw new Error(`${rt}: android and ios run different commits (${commits}) — handle by hand`);
    const base = commits[0];
    const wt = path.join(APP, `ota-cutover-${rt}`);
    if (!fs.existsSync(wt)) sh('git', ['worktree', 'add', '--detach', wt, base]);
    node([path.join(ROOT, 'vps/db/session-key-patch.mjs'), path.join(wt, 'src/lib/supabase.ts'), ref]);
    if (sh('git', ['status', '--porcelain', '--', 'src/lib/supabase.ts'], wt).trim()) {
      sh('git', ['-c', 'user.name=cutover', '-c', 'user.email=cutover@localhost', 'commit', '-qam', `Cut-over ${rt}: API on ${NEW_URL}, session key pinned`], wt);
    }
    fs.writeFileSync(path.join(wt, '.env'), envText.replace(/^EXPO_PUBLIC_SUPABASE_URL=.*$/m, `EXPO_PUBLIC_SUPABASE_URL=${NEW_URL}`));
    if (!fs.existsSync(path.join(wt, 'node_modules'))) { console.log(`${rt}: npm ci …`); sh('npm', ['ci', '--no-audit', '--no-fund'], wt); }
    const dry = path.join(APP, `ota-cutover-dry-${rt}`);
    fs.rmSync(dry, { recursive: true, force: true }); fs.mkdirSync(dry);
    node(['scripts/ota/publish.mjs', '--skip-env-check', '--key', KEY, '--local', dry], wt);
    // the exported bundles must carry the new URL and never the hosted one
    const blobs = fs.readdirSync(path.join(dry, 'assets')).map((f) => fs.readFileSync(path.join(dry, 'assets', f)));
    const hasNew = blobs.some((b) => b.includes(NEW_URL)), hasOld = blobs.some((b) => b.includes(hostedUrl));
    const pinned = blobs.some((b) => b.includes(`sb-${ref}-auth-token`));
    console.log(`${rt}: base ${base} · bundle has new URL ${hasNew} · hosted URL ${hasOld} · pinned key ${pinned}`);
    if (!hasNew || hasOld || !pinned) throw new Error(`${rt}: export check failed`);
    state[rt] = { ...(state[rt] ?? {}), base, prev: { android: l.android.id, ios: l.ios.id }, prepared: new Date().toISOString() };
  }
  save();
  console.log('prep OK');
} else if (cmd === 'publish') {
  for (const rt of RUNTIMES) {
    if (!state[rt]?.prepared) throw new Error(`${rt}: run prep first`);
    const wt = path.join(APP, `ota-cutover-${rt}`);
    const out = node(['scripts/ota/publish.mjs', '--skip-env-check', '--key', KEY], wt);
    const ids = {};
    for (const p of PLATFORMS) ids[p] = out.match(new RegExp(`^${p}: ([0-9a-f-]{36}) `, 'm'))?.[1];
    if (!ids.android || !ids.ios) throw new Error(`${rt}: could not read the update ids:\n${out}`);
    state[rt].ids = ids; save();
    console.log(`${rt}: uploaded android ${ids.android} · ios ${ids.ios} (not live)`);
  }
} else if (cmd === 'activate' || cmd === 'rollback') {
  for (const rt of RUNTIMES) {
    for (const p of PLATFORMS) {
      const id = cmd === 'activate' ? state[rt]?.ids?.[p] : state[rt]?.prev?.[p];
      if (cmd === 'activate' && !id) throw new Error(`${rt} ${p}: nothing published`);
      node(['scripts/ota/activate.mjs', '--runtime', rt, '--platform', p, ...(id ? ['--id', id] : ['--none']), '--key', KEY]);
      console.log(`${rt} ${p}: ${cmd === 'activate' ? 'live' : 'back to'} ${id ?? 'store bundle'}`);
    }
  }
} else {
  console.error('usage: cutover-ota.mjs prep|publish|activate|rollback'); process.exit(2);
}
